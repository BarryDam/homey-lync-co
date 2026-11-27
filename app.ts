import Homey from 'homey';
import FlowCardTriggerDevice from 'homey/lib/FlowCardTriggerDevice';
import LynkCoClient, { type AuthState, type VehicleData } from './lib/lynkco-client';
import LynkCoDevice = require('./drivers/lynkco/device');

const AUTH_SETTINGS_KEY = 'lynkco_auth_v1';

class LynkCoApp extends Homey.App {
  client!: LynkCoClient;
  private chargingStartedTrigger!: FlowCardTriggerDevice;
  private chargingCompletedTrigger!: FlowCardTriggerDevice;
  private chargingStoppedTrigger!: FlowCardTriggerDevice;

  async onInit() {
    this.client = new LynkCoClient(
      () => (this.homey.settings.get(AUTH_SETTINGS_KEY) as AuthState | undefined) ?? null,
      (auth) => this.homey.settings.set(AUTH_SETTINGS_KEY, auth),
    );
    this.log('Lynk & Co app is ready');

    this.chargingStartedTrigger = this.homey.flow.getDeviceTriggerCard('charging-started');
    this.chargingCompletedTrigger = this.homey.flow.getDeviceTriggerCard('charging-completed');
    this.chargingStoppedTrigger = this.homey.flow.getDeviceTriggerCard('charging-stopped');

    this.homey.flow.getActionCard('start-climate').registerRunListener(
      async ({ device }: { device: LynkCoDevice }) => {
        await device.startClimate();
        return true;
      },
    );

    this.homey.flow.getActionCard('stop-climate').registerRunListener(
      async ({ device }: { device: LynkCoDevice }) => {
        await device.stopClimate();
        return true;
      },
    );

    this.homey.flow.getActionCard('refresh-vehicle').registerRunListener(
      async ({ device }: { device: LynkCoDevice }) => {
        await device.refreshVehicle();
        return true;
      },
    );

    const remoteControlActions: Array<[string, (device: LynkCoDevice) => Promise<void>]> = [
      ['start-flash-lights', (device) => device.startFlashLights()],
      ['stop-flash-lights', (device) => device.stopFlashLights()],
      ['start-honk', (device) => device.startHonk()],
      ['stop-honk', (device) => device.stopHonk()],
      ['start-honk-flash', (device) => device.startHonkFlash()],
    ];
    for (const [id, action] of remoteControlActions) {
      this.homey.flow.getActionCard(id).registerRunListener(
        async ({ device }: { device: LynkCoDevice }) => {
          await action(device);
          return true;
        },
      );
    }

    this.homey.flow.getConditionCard('openings-not-closed').registerRunListener(
      async ({ device }: { device: LynkCoDevice }) => {
        await device.refreshVehicleIfStale();
        return device.areOpeningsNotClosed();
      },
    );

    this.homey.flow.getActionCard('get-openings-status').registerRunListener(
      async ({ device }: { device: LynkCoDevice }) => {
        await device.refreshVehicleIfStale();
        return { not_closed_items: device.getNotClosedOpenings() };
      },
    );
  }

  async connectAccount(redirectUri: string, codeVerifier: string, expectedVin?: string) {
    return this.client.connectAccount(redirectUri, codeVerifier, expectedVin);
  }

  async getVehicleData(vin: string): Promise<VehicleData> {
    return this.client.getVehicleData(vin);
  }

  async getVehicleAddress(latitude: number, longitude: number): Promise<string | undefined> {
    return this.client.getVehicleAddress(latitude, longitude);
  }

  async setLocked(vin: string, locked: boolean): Promise<void> {
    return this.client.setLocked(vin, locked);
  }

  async setClimate(vin: string, active: boolean): Promise<void> {
    return this.client.setClimate(vin, active);
  }

  async startFlashLights(vin: string): Promise<void> {
    return this.client.startFlashLights(vin);
  }

  async stopFlashLights(vin: string): Promise<void> {
    return this.client.stopFlashLights(vin);
  }

  async startHonk(vin: string): Promise<void> {
    return this.client.startHonk(vin);
  }

  async stopHonk(vin: string): Promise<void> {
    return this.client.stopHonk(vin);
  }

  async startHonkFlash(vin: string): Promise<void> {
    return this.client.startHonkFlash(vin);
  }

  async triggerChargingStarted(device: LynkCoDevice): Promise<void> {
    await this.chargingStartedTrigger.trigger(device).catch((error: Error) => {
      this.error('Failed to trigger charging-started Flow:', error);
    });
  }

  async triggerChargingCompleted(device: LynkCoDevice): Promise<void> {
    await this.chargingCompletedTrigger.trigger(device).catch((error: Error) => {
      this.error('Failed to trigger charging-completed Flow:', error);
    });
  }

  async triggerChargingStopped(device: LynkCoDevice): Promise<void> {
    await this.chargingStoppedTrigger.trigger(device).catch((error: Error) => {
      this.error('Failed to trigger charging-stopped Flow:', error);
    });
  }
}

export = LynkCoApp;
