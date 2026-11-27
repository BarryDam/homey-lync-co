import Homey from 'homey';
import LynkCoApp = require('../../app');
import { VehicleData } from '../../lib/lynkco-client';
import {
  getBatteryIndicatorUnits,
  getBatteryStatusText,
  getChargingStatus,
  getChargingTransition,
} from '../../lib/charging-state';
import { getOpeningsStatus, type OpeningsStatus } from '../../lib/openings-state';

type JsonRecord = Record<string, unknown>;

const CHARGING_STATE_STORE_KEY = 'lynkco_charger_state';
const NEW_DEVICE_CAPABILITIES = [
  'lynkco_battery_level',
  'lynkco_charging_status',
  'lynkco_openings_status',
  'lynkco_location_available',
  'lynkco_vehicle_address',
  'lynkco_latitude',
  'lynkco_longitude',
  'lynkco_start_pre_climate',
  'button.lynkco_flash_lights',
  'button.lynkco_stop_flash_lights',
  'button.lynkco_honk',
  'button.lynkco_stop_honk',
  'button.lynkco_honk_flash',
];

function getPath(source: JsonRecord, path: string): unknown {
  let value: unknown = source;
  for (const key of path.split('.')) {
    if (!value || typeof value !== 'object' || !(key in value)) return undefined;
    value = (value as JsonRecord)[key];
  }
  return value;
}

function numericValue(value: unknown): number | undefined {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return undefined;
}

function coordinateValue(value: unknown, min: number, max: number): number | undefined {
  const parsed = numericValue(value);
  if (parsed === undefined || parsed < min || parsed > max) return undefined;
  return Math.round(parsed * 1_000_000) / 1_000_000;
}

function booleanValue(value: unknown): boolean | undefined {
  if (typeof value === 'boolean') return value;
  if (typeof value === 'number') return value === 1 ? true : value === 0 ? false : undefined;
  if (typeof value !== 'string') return undefined;
  if (['true', '1', 'active', 'on', 'engine_running'].includes(value.toLowerCase())) return true;
  if (['false', '0', 'inactive', 'off', 'engine_off'].includes(value.toLowerCase())) return false;
  return undefined;
}

class LynkCoDevice extends Homey.Device {
  private pollInterval?: NodeJS.Timeout;
  private refreshInProgress?: Promise<void>;
  private lastVehicleUpdateAt?: number;
  private openingsStatus?: OpeningsStatus;
  private lastAddressLookupKey?: string;
  private lastBatteryIndicatorChargingState?: boolean;

  async onInit() {
    for (const capability of NEW_DEVICE_CAPABILITIES) {
      if (!this.hasCapability(capability)) await this.addCapability(capability);
    }

    this.registerCapabilityListener('locked', async (locked: boolean) => {
      await this.getApp().setLocked(this.getData().vin, locked);
    });

    const remoteControlButtons: Array<[string, () => Promise<void>]> = [
      ['lynkco_start_pre_climate', () => this.startClimate()],
      ['button.lynkco_flash_lights', () => this.startFlashLights()],
      ['button.lynkco_stop_flash_lights', () => this.stopFlashLights()],
      ['button.lynkco_honk', () => this.startHonk()],
      ['button.lynkco_stop_honk', () => this.stopHonk()],
      ['button.lynkco_honk_flash', () => this.startHonkFlash()],
    ];
    for (const [capability, action] of remoteControlButtons) {
      this.registerCapabilityListener(capability, async () => {
        await action();
      });
    }

    await this.refreshVehicle().catch((error: Error) => {
      this.error('Initial vehicle update failed:', error);
      this.setUnavailable(error.message);
    });

    this.pollInterval = setInterval(() => {
      void this.refreshVehicle().catch((error: Error) => {
        this.error('Vehicle update failed:', error);
        this.setUnavailable(error.message);
      });
    }, 5 * 60 * 1000);
  }

  async onDeleted() {
    if (this.pollInterval) clearInterval(this.pollInterval);
  }

  async refreshVehicle(): Promise<void> {
    if (this.refreshInProgress) return this.refreshInProgress;

    const refresh = this.updateVehicle();
    this.refreshInProgress = refresh;
    try {
      await refresh;
    } finally {
      if (this.refreshInProgress === refresh) this.refreshInProgress = undefined;
    }
  }

  async refreshVehicleIfStale(): Promise<void> {
    if (this.lastVehicleUpdateAt && Date.now() - this.lastVehicleUpdateAt < 30_000) return;
    await this.refreshVehicle();
  }

  private async updateVehicle(): Promise<void> {
    const data = await this.getApp().getVehicleData(this.getData().vin);
    await this.updateCapabilities(data);
    this.lastVehicleUpdateAt = Date.now();
    this.setAvailable();
  }

  async startClimate(): Promise<void> {
    await this.getApp().setClimate(this.getData().vin, true);
  }

  async stopClimate(): Promise<void> {
    await this.getApp().setClimate(this.getData().vin, false);
  }

  async startFlashLights(): Promise<void> {
    await this.getApp().startFlashLights(this.getData().vin);
  }

  async stopFlashLights(): Promise<void> {
    await this.getApp().stopFlashLights(this.getData().vin);
  }

  async startHonk(): Promise<void> {
    await this.getApp().startHonk(this.getData().vin);
  }

  async stopHonk(): Promise<void> {
    await this.getApp().stopHonk(this.getData().vin);
  }

  async startHonkFlash(): Promise<void> {
    await this.getApp().startHonkFlash(this.getData().vin);
  }

  areOpeningsNotClosed(): boolean {
    return this.openingsStatus !== undefined && this.openingsStatus.state !== 'closed';
  }

  getNotClosedOpenings(): string {
    if (this.openingsStatus) return this.openingsStatus.notClosedItems;
    return this.homey.i18n.getLanguage().toLowerCase().startsWith('nl')
      ? 'Openingsstatus niet beschikbaar'
      : 'Opening status unavailable';
  }

  private getApp(): LynkCoApp {
    return this.homey.app as LynkCoApp;
  }

  private async updateCapabilities({ record, shadow }: VehicleData): Promise<void> {
    const batteryLevel = numericValue(getPath(record, 'electricStatus.chargeLevel'));
    const readings: Array<[string, number | boolean | undefined]> = [
      ['measure_battery', batteryLevel],
      ['lynkco_battery_level', batteryLevel],
      ['measure_temperature', numericValue(getPath(record, 'climate.interiorTemp.temp'))],
      ['lynkco_odometer', numericValue(getPath(record, 'odometer.odometerKm'))],
      ['lynkco_electric_range', numericValue(getPath(record, 'electricStatus.distanceToEmptyOnBatteryOnly'))],
      ['lynkco_fuel_level', numericValue(getPath(record, 'fuel.level'))],
      ['lynkco_pre_climate_active', booleanValue(getPath(record, 'climate.preClimateActive'))],
      ['lynkco_latitude', coordinateValue(getPath(record, 'position.latitude'), -90, 90)],
      ['lynkco_longitude', coordinateValue(getPath(record, 'position.longitude'), -180, 180)],
    ];

    for (const [capability, value] of readings) {
      if (value !== undefined) {
        await this.setCapabilityValue(capability, value);
      }
    }

    await this.updateVehicleLocation(record);

    this.openingsStatus = getOpeningsStatus(shadow, this.homey.i18n.getLanguage());
    await this.setCapabilityValue('lynkco_openings_status', this.openingsStatus.summary);

    await this.updateChargingState(
      getPath(shadow, 'evs.chargerStatusData.chargerState'),
      batteryLevel ?? numericValue(this.getCapabilityValue('measure_battery')),
    );

    const lockStatus = getPath(shadow, 'vls.doorLocksStatus');
    if (lockStatus === 'DOOR_LOCKS_STATUS_LOCKED' || lockStatus === 'DOOR_LOCKS_STATUS_SAFE_LOCKED') {
      await this.setCapabilityValue('locked', true);
    } else if (lockStatus === 'DOOR_LOCKS_STATUS_UNLOCKED') {
      await this.setCapabilityValue('locked', false);
    }
  }

  private async updateVehicleLocation(record: JsonRecord): Promise<void> {
    const latitude = coordinateValue(getPath(record, 'position.latitude'), -90, 90);
    const longitude = coordinateValue(getPath(record, 'position.longitude'), -180, 180);
    const locationAvailable = latitude !== undefined && longitude !== undefined;
    await this.setCapabilityValue('lynkco_location_available', locationAvailable);

    if (!locationAvailable) {
      this.lastAddressLookupKey = undefined;
      await this.setCapabilityValue('lynkco_vehicle_address', this.getLocationUnavailableText());
      return;
    }

    const lookupKey = `${latitude.toFixed(4)},${longitude.toFixed(4)}`;
    if (lookupKey === this.lastAddressLookupKey) return;

    try {
      const address = await this.getApp().getVehicleAddress(latitude, longitude);
      await this.setCapabilityValue(
        'lynkco_vehicle_address',
        address ?? this.getLocationUnavailableText(),
      );
      this.lastAddressLookupKey = lookupKey;
    } catch (error) {
      this.error('Vehicle address lookup failed:', error);
      await this.setCapabilityValue('lynkco_vehicle_address', this.getLocationUnavailableText());
    }
  }

  private getLocationUnavailableText(): string {
    return this.homey.i18n.getLanguage().toLowerCase().startsWith('nl')
      ? 'Locatie niet beschikbaar'
      : 'Location unavailable';
  }

  private async updateChargingState(state: unknown, batteryLevel?: number): Promise<void> {
    const chargingStatus = getChargingStatus(state);
    const isCharging = chargingStatus === 'charging';
    if (this.lastBatteryIndicatorChargingState !== isCharging) {
      try {
        await this.setCapabilityOptions('measure_battery', {
          units: getBatteryIndicatorUnits(isCharging),
        });
        this.lastBatteryIndicatorChargingState = isCharging;
      } catch (error) {
        this.error('Failed to update battery indicator charging label:', error);
      }
    }

    const statusText = getBatteryStatusText(
      batteryLevel,
      isCharging,
      this.homey.i18n.getLanguage(),
    );
    await this.setCapabilityValue('lynkco_charging_status', statusText);

    const transition = getChargingTransition(
      this.getStoreValue(CHARGING_STATE_STORE_KEY),
      state,
      batteryLevel,
    );
    if (transition.nextState) {
      await this.setStoreValue(CHARGING_STATE_STORE_KEY, transition.nextState);
    }

    const app = this.getApp();
    if (transition.event === 'charging-started') await app.triggerChargingStarted(this);
    if (transition.event === 'charging-completed') await app.triggerChargingCompleted(this);
    if (transition.event === 'charging-stopped') await app.triggerChargingStopped(this);
  }
}

export = LynkCoDevice;
