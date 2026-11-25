const CHARGING = 'CHARGER_STATE_CHARGN';

const KNOWN_STATES = new Set([
  'CHARGER_STATE_IDLE',
  'CHARGER_STATE_PRE_STRT',
  CHARGING,
  'CHARGER_STATE_ALRM',
  'CHARGER_STATE_SRV',
  'CHARGER_STATE_DIAG',
  'CHARGER_STATE_BOOT',
  'CHARGER_STATE_RSTRT',
]);

export type ChargingFlowEvent =
  | 'charging-started'
  | 'charging-completed'
  | 'charging-stopped';

export interface ChargingTransition {
  nextState?: string;
  event?: ChargingFlowEvent;
}

export function getChargingTransition(
  previousState: unknown,
  currentState: unknown,
  batteryLevel?: number,
): ChargingTransition {
  if (typeof currentState !== 'string' || !KNOWN_STATES.has(currentState)) return {};

  if (typeof previousState !== 'string' || !KNOWN_STATES.has(previousState)) {
    return { nextState: currentState };
  }

  if (previousState === currentState) return { nextState: currentState };
  if (previousState !== CHARGING && currentState === CHARGING) {
    return { nextState: currentState, event: 'charging-started' };
  }
  if (previousState === CHARGING && currentState !== CHARGING) {
    if (typeof batteryLevel !== 'number' || !Number.isFinite(batteryLevel)) return {};
    return {
      nextState: currentState,
      event: batteryLevel >= 100 ? 'charging-completed' : 'charging-stopped',
    };
  }

  return { nextState: currentState };
}
