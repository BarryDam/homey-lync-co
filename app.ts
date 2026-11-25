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
  }

  async connectAccount(redirectUri: string, codeVerifier: string) {
    return this.client.connectAccount(redirectUri, codeVerifier);
  }

  async getVehicleData(vin: string): Promise<VehicleData> {
    return this.client.getVehicleData(vin);
  }

  async setLocked(vin: string, locked: boolean): Promise<void> {
    return this.client.setLocked(vin, locked);
  }

  async setClimate(vin: string, active: boolean): Promise<void> {
    return this.client.setClimate(vin, active);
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
