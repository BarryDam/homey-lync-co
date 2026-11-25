import Homey from 'homey';
import LynkCoApp = require('../../app');
import { VehicleData } from '../../lib/lynkco-client';
import { getChargingTransition } from '../../lib/charging-state';

type JsonRecord = Record<string, unknown>;

const CHARGING_STATE_STORE_KEY = 'lynkco_charger_state';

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

  async onInit() {
    this.registerCapabilityListener('locked', async (locked: boolean) => {
      await this.getApp().setLocked(this.getData().vin, locked);
    });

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

  private async updateVehicle(): Promise<void> {
    const data = await this.getApp().getVehicleData(this.getData().vin);
    await this.updateCapabilities(data);
    this.setAvailable();
  }

  async startClimate(): Promise<void> {
    await this.getApp().setClimate(this.getData().vin, true);
  }

  async stopClimate(): Promise<void> {
    await this.getApp().setClimate(this.getData().vin, false);
  }

  private getApp(): LynkCoApp {
    return this.homey.app as LynkCoApp;
  }

  private async updateCapabilities({ record, shadow }: VehicleData): Promise<void> {
    const batteryLevel = numericValue(getPath(record, 'electricStatus.chargeLevel'));
    const readings: Array<[string, number | boolean | undefined]> = [
      ['measure_battery', batteryLevel],
      ['measure_temperature', numericValue(getPath(record, 'climate.interiorTemp.temp'))],
      ['lynkco_odometer', numericValue(getPath(record, 'odometer.odometerKm'))],
      ['lynkco_electric_range', numericValue(getPath(record, 'electricStatus.distanceToEmptyOnBatteryOnly'))],
      ['lynkco_fuel_level', numericValue(getPath(record, 'fuel.level'))],
      ['lynkco_pre_climate_active', booleanValue(getPath(record, 'climate.preClimateActive'))],
    ];

    for (const [capability, value] of readings) {
      if (value !== undefined) {
        await this.setCapabilityValue(capability, value);
      }
    }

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

  private async updateChargingState(state: unknown, batteryLevel?: number): Promise<void> {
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
