import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { request } from 'node:https';
import { formatVehicleAddress } from './vehicle-location';

const LOGIN_BASE_URL = 'https://login.lynkco.com/lynkcoprod.onmicrosoft.com/b2c_1a_signin_mfa/';
const TOKEN_URL = `${LOGIN_BASE_URL}oauth2/v2.0/token`;
const REFRESH_TOKEN_URL =
  'https://login.lynkco.com/dc6c7c0c-5ba7-414a-a7d1-d62ca1f73d13/b2c_1a_signin_mfa/oauth2/v2.0/token';
const CLIENT_ID = 'c3e13a0c-8ba7-4ea5-9a21-ecd75830b9e9';
const REDIRECT_URI = 'msauth://prod.lynkco.app.crisp.prod/2jmj7l5rSw0yVb%2FvlWAYkK%2FYBwk%3D';
const SCOPE_BASE_URL = 'https://lynkcoprod.onmicrosoft.com/mobile-app-web-api/mobile';
const DEVICE_LOGIN_URL =
  'https://iam-service-prod.westeurope.cloudapp.azure.com/validate-session';
const USER_LIFECYCLE_URL =
  'https://user-lifecycle-tls.aion.connectedcar.cloud/user-lifecycle/api/provisioning/v1/users/';
const VEHICLE_DATA_URL =
  'https://vehicle-data-tls.aion.connectedcar.cloud/api/v1/vds/vehicles/';
const VEHICLE_CONTROL_URL =
  'https://remote-vehicle-control-tls.aion.connectedcar.cloud/api/v1/rvc/vehicles/';
const DELEGATED_DRIVER_URL =
  'https://delegated-driver-tls.aion.connectedcar.cloud/delegated-driver/api/delegateddriver/v1/vehicle/';
const GEOSPATIAL_LOCATION_URL =
  'https://geospatial-locator-tls.aion.connectedcar.cloud/geospatial-locator/api/geocoding/v1/position';

const APP_USER_AGENT = 'LynkCo/3016 CFNetwork/1492.0.1 Darwin/23.3.0';
const UNVERIFIED_TLS_HOSTS = new Set([
  new URL(USER_LIFECYCLE_URL).hostname,
  new URL(VEHICLE_DATA_URL).hostname,
  new URL(VEHICLE_CONTROL_URL).hostname,
  new URL(DELEGATED_DRIVER_URL).hostname,
  new URL(GEOSPATIAL_LOCATION_URL).hostname,
]);

export function usesUnverifiedTls(hostname: string): boolean {
  return UNVERIFIED_TLS_HOSTS.has(hostname);
}

export interface AuthState {
  accessToken: string;
  refreshToken: string;
  cccToken: string;
  userId: string;
  cccTokenExpiresAt?: number;
}

export interface VehicleData {
  record: Record<string, unknown>;
  shadow: Record<string, unknown>;
}

export interface VehicleSummary {
  vin: string;
}

interface TokenResponse {
  access_token?: string;
  refresh_token?: string;
  id_token?: string;
}

interface JwtClaims {
  exp?: number;
  snowflakeId?: string;
}

interface DriverResponse {
  drivers?: Array<{ userId?: string }>;
}

interface VehicleRolesResponse {
  roles?: Array<{ vin?: string }>;
}

interface DeviceLoginResponse {
  cccToken?: string;
}

type HonkFlashCommand = 'START' | 'STOP';
type HonkFlashControl = 'FLASH' | 'HONK' | 'HONK_FLASH';
type VehicleCommand = 'doorlock' | 'doorunlock' | 'climate' | 'honkflash';
type RequestOperation = 'request' | 'driver lookup' | 'remote command';

export class LynkCoApiError extends Error {
  constructor(message: string, readonly statusCode?: number) {
    super(message);
    this.name = 'LynkCoApiError';
  }
}

type ApiErrorHeaders = Readonly<Record<string, string | string[] | undefined>>;

const SAFE_DIAGNOSTIC_VALUE = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,99}$/;

function getSafeDiagnosticValue(value: unknown): string | undefined {
  return typeof value === 'string' && SAFE_DIAGNOSTIC_VALUE.test(value) ? value : undefined;
}

function getErrorCode(value: unknown): string | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
  const record = value as Record<string, unknown>;
  for (const key of ['errorCode', 'error_code', 'code']) {
    const code = getSafeDiagnosticValue(record[key]);
    if (code) return code;
  }
  return undefined;
}

export function getSafeApiErrorDiagnostics(
  responseBody: string,
  headers: ApiErrorHeaders = {},
): { errorCode?: string; requestId?: string } {
  let parsedBody: unknown;
  try {
    parsedBody = JSON.parse(responseBody);
  } catch {
    parsedBody = undefined;
  }

  const bodyRecord =
    parsedBody && typeof parsedBody === 'object' && !Array.isArray(parsedBody)
      ? (parsedBody as Record<string, unknown>)
      : undefined;
  const nestedError = bodyRecord?.error;
  const errorCode =
    getErrorCode(parsedBody)
    ?? getErrorCode(nestedError)
    ?? getSafeDiagnosticValue(nestedError);
  const headerRequestId = ['x-request-id', 'x-correlation-id', 'x-ms-request-id', 'request-id']
    .map((name) => headers[name])
    .map((value) => (Array.isArray(value) ? value[0] : value))
    .map(getSafeDiagnosticValue)
    .find((value) => value !== undefined);
  const bodyRequestId = [
    bodyRecord?.requestId,
    bodyRecord?.request_id,
    bodyRecord?.correlationId,
    bodyRecord?.correlation_id,
  ]
    .map(getSafeDiagnosticValue)
    .find((value) => value !== undefined);

  return {
    ...(errorCode ? { errorCode } : {}),
    ...((headerRequestId ?? bodyRequestId) ? { requestId: headerRequestId ?? bodyRequestId } : {}),
  };
}

function requestJson<T>(
  url: string,
  method = 'GET',
  headers: Record<string, string> = {},
  body?: string,
  operation: RequestOperation = 'request',
): Promise<T> {
  return new Promise((resolve, reject) => {
    const outgoing = request(
      url,
      {
        method,
        headers: {
          accept: 'application/json',
          'user-agent': APP_USER_AGENT,
          ...headers,
        },
        ...(usesUnverifiedTls(new URL(url).hostname) ? { rejectUnauthorized: false } : {}),
      },
      (response) => {
        const chunks: Buffer[] = [];
        response.on('data', (chunk: Buffer) => chunks.push(chunk));
        response.on('error', reject);
        response.on('end', () => {
          const statusCode = response.statusCode ?? 0;
          const responseBody = Buffer.concat(chunks).toString('utf8');
          if (statusCode < 200 || statusCode >= 300) {
            const { errorCode, requestId } = getSafeApiErrorDiagnostics(responseBody, response.headers);
            const diagnostics = [
              errorCode ? `API code ${errorCode}` : undefined,
              requestId ? `request ID ${requestId}` : undefined,
            ].filter((detail): detail is string => detail !== undefined);
            const suffix = diagnostics.length > 0 ? `; ${diagnostics.join(', ')}` : '';
            reject(new LynkCoApiError(`Lynk & Co ${operation} failed (HTTP ${statusCode}${suffix}).`, statusCode));
            return;
          }
          if (responseBody.length === 0) {
            resolve(undefined as T);
            return;
          }
          try {
            resolve(JSON.parse(responseBody) as T);
          } catch {
            reject(new LynkCoApiError('Lynk & Co returned an invalid response.'));
          }
        });
      },
    );

    outgoing.setTimeout(30000, () => {
      outgoing.destroy(new Error('Lynk & Co request timed out.'));
    });
    outgoing.on('error', reject);
    outgoing.end(body);
  });
}

function getJwtClaims(token: string): JwtClaims {
  const payload = token.split('.')[1];
  if (!payload) {
    throw new LynkCoApiError('The Lynk & Co identity token is invalid.');
  }

  try {
    return JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as JwtClaims;
  } catch {
    throw new LynkCoApiError('The Lynk & Co identity token is invalid.');
  }
}

function getCodeFromRedirect(value: string): string {
  const trimmed = value.trim();
  if (!trimmed) {
    throw new LynkCoApiError('Paste the Lynk & Co authorization code or redirect URL.');
  }

  if (trimmed.includes('://') || trimmed.includes('?') || trimmed.includes('#')) {
    try {
      const parsed = new URL(trimmed);
      const code =
        parsed.searchParams.get('code') ??
        new URLSearchParams(parsed.hash.replace(/^#/, '')).get('code');
      if (code) return code;
    } catch {
      const codeMatch = trimmed.match(/[?&#]code=([^&#]+)/);
      if (codeMatch) return decodeURIComponent(codeMatch[1]);
    }
    throw new LynkCoApiError(
      'No authorization code was found. Paste the final msauth:// redirect URL or the code after code=, not the original login URL.',
    );
  }

  return trimmed;
}

function createAuthorizationRequest(): { url: string; codeVerifier: string } {
  const codeVerifier = randomBytes(32).toString('hex');
  const codeChallenge = createHash('sha256').update(codeVerifier).digest('base64url');
  const authorizationUrl = new URL(`${LOGIN_BASE_URL}oauth2/v2.0/authorize`);
  authorizationUrl.search = new URLSearchParams({
    response_type: 'code',
    scope: `${SCOPE_BASE_URL}.read ${SCOPE_BASE_URL}.write profile offline_access`,
    code_challenge: codeChallenge,
    code_challenge_method: 'S256',
    redirect_uri: REDIRECT_URI,
    client_id: CLIENT_ID,
  }).toString();

  return { url: authorizationUrl.toString(), codeVerifier };
}

export default class LynkCoClient {
  private refreshInProgress?: Promise<AuthState>;

  constructor(
    private readonly readAuth: () => AuthState | null,
    private readonly saveAuth: (auth: AuthState) => void,
  ) {}

  createAuthorizationRequest() {
    return createAuthorizationRequest();
  }

  async connectAccount(
    redirectUri: string,
    codeVerifier: string,
    expectedVin?: string,
  ): Promise<VehicleSummary[]> {
    const code = getCodeFromRedirect(redirectUri);
    const tokens = await requestJson<TokenResponse>(
      TOKEN_URL,
      'POST',
      {
        'content-type': 'application/x-www-form-urlencoded',
        'x-ms-pkeyauth+': '1.0',
        'x-client-last-telemetry': '4|0|||',
        'x-client-ver': '1.2.22',
        'user-agent': 'LynkCo/3047 CFNetwork/1494.0.7 Darwin/23.4.0',
      },
      new URLSearchParams({
        client_info: '1',
        scope: `${SCOPE_BASE_URL}.read ${SCOPE_BASE_URL}.write openid profile offline_access`,
        code,
        grant_type: 'authorization_code',
        code_verifier: codeVerifier,
        redirect_uri: REDIRECT_URI,
        client_id: CLIENT_ID,
      }).toString(),
    );

    if (!tokens.access_token || !tokens.refresh_token || !tokens.id_token) {
      throw new LynkCoApiError('Lynk & Co did not return all required login tokens.');
    }

    const userId = getJwtClaims(tokens.id_token).snowflakeId;
    if (!userId) {
      throw new LynkCoApiError('Could not read the Lynk & Co account ID from the login response.');
    }

    const cccToken = await this.sendDeviceLogin(tokens.access_token);
    const auth: AuthState = {
      accessToken: tokens.access_token,
      refreshToken: tokens.refresh_token,
      cccToken,
      userId,
      cccTokenExpiresAt: this.getExpiryTimestamp(cccToken),
    };
    const vehicles = await this.fetchUserVehicles(auth);
    if (vehicles.length === 0) {
      throw new LynkCoApiError('No active vehicles were found for this Lynk & Co account.');
    }
    if (expectedVin && !vehicles.some(({ vin }) => vin === expectedVin)) {
      throw new LynkCoApiError('This Lynk & Co account does not have access to the vehicle being repaired.');
    }

    this.saveAuth(auth);
    return vehicles;
  }

  async getVehicleData(vin: string): Promise<VehicleData> {
    const [record, shadow] = await Promise.all([
      this.authorizedRequest<Record<string, unknown>>(`${VEHICLE_DATA_URL}${encodeURIComponent(vin)}/data/record`),
      this.authorizedRequest<Record<string, unknown>>(`${VEHICLE_DATA_URL}${encodeURIComponent(vin)}/data/shadow`),
    ]);
    return { record, shadow };
  }

  async getVehicleAddress(latitude: number, longitude: number): Promise<string | undefined> {
    const url = new URL(GEOSPATIAL_LOCATION_URL);
    url.searchParams.set('latitude', String(latitude));
    url.searchParams.set('longitude', String(longitude));
    const response = await this.authorizedRequest<unknown>(url.toString());
    return formatVehicleAddress(response);
  }

  async setLocked(vin: string, locked: boolean): Promise<void> {
    const body = locked
      ? {
          doorItems: ['ALL_DOORS'],
          targetItems: ['TRUNK', 'HOOD', 'TANK_FLAG', 'BACK_CHARGE_LID', 'FRONT_CHARGE_LID'],
        }
      : {
          doorItems: ['ALL_DOORS'],
          targetItems: ['TRUNK', 'FRONT_CHARGE_LID'],
          durationInSeconds: 15,
          timeStart: 0,
        };
    await this.sendVehicleCommand(vin, locked ? 'doorlock' : 'doorunlock', body);
  }

  async setClimate(vin: string, active: boolean): Promise<void> {
    const body = active
      ? {
          climateLevel: 'MEDIUM',
          command: 'START',
          dayofweek: ['ONCE'],
          durationInSeconds: 15 * 60,
          scheduledTime: 10,
          heatItems: ['ALL'],
          startTimeOfDay: '00:00',
          timerId: '1',
          ventilationItems: ['ALL'],
        }
      : {
          command: 'STOP',
          dayofweek: ['ONCE'],
          startTimeOfDay: '00:00',
          durationInSeconds: 1,
          timerId: '1',
          ventilationItems: ['ALL'],
          scheduledTime: 10,
        };
    await this.sendVehicleCommand(vin, 'climate', body);
  }

  async startFlashLights(vin: string): Promise<void> {
    await this.setHonkFlash(vin, 'START', 'FLASH');
  }

  async stopFlashLights(vin: string): Promise<void> {
    await this.setHonkFlash(vin, 'STOP', 'FLASH');
  }

  async startHonk(vin: string): Promise<void> {
    await this.setHonkFlash(vin, 'START', 'HONK');
  }

  async stopHonk(vin: string): Promise<void> {
    await this.setHonkFlash(vin, 'STOP', 'HONK');
  }

  async startHonkFlash(vin: string): Promise<void> {
    await this.setHonkFlash(vin, 'START', 'HONK_FLASH');
  }

  private async setHonkFlash(
    vin: string,
    command: HonkFlashCommand,
    control: HonkFlashControl,
  ): Promise<void> {
    await this.sendVehicleCommand(vin, 'honkflash', { command, control });
  }

  private async sendVehicleCommand(
    vin: string,
    command: VehicleCommand,
    body: Record<string, unknown>,
  ): Promise<void> {
    const userId = await this.getVehicleUserId(vin);
    await this.authorizedRequest<void>(
      `${VEHICLE_CONTROL_URL}${encodeURIComponent(vin)}/remotecontrol/${command}`,
      'POST',
      body,
      { userId, operation: 'remote command' },
    );
  }

  private async authorizedRequest<T>(
    url: string,
    method = 'GET',
    body?: Record<string, unknown>,
    { userId, operation }: { userId?: string; operation?: RequestOperation } = {},
  ): Promise<T> {
    const send = async (auth: AuthState) =>
      requestJson<T>(
        url,
        method,
        {
          authorization: `Bearer ${auth.cccToken}`,
          ...(userId ? { userId } : {}),
          ...(body ? { 'content-type': 'application/json' } : {}),
        },
        body ? JSON.stringify(body) : undefined,
        operation,
      );

    const auth = await this.getAuth();
    try {
      return await send(auth);
    } catch (error) {
      if (!(error instanceof LynkCoApiError) || error.statusCode !== 401) throw error;
      return send(await this.refreshAuth(true));
    }
  }

  private async getAuth(): Promise<AuthState> {
    const auth = this.readAuth();
    if (!auth) {
      throw new LynkCoApiError('Link your Lynk & Co account before refreshing vehicle data.');
    }

    if (auth.cccTokenExpiresAt && auth.cccTokenExpiresAt < Date.now() + 60_000) {
      return this.refreshAuth(false);
    }
    return auth;
  }

  private async refreshAuth(force: boolean): Promise<AuthState> {
    if (this.refreshInProgress) return this.refreshInProgress;

    const currentAuth = this.readAuth();
    if (!currentAuth) {
      throw new LynkCoApiError('Link your Lynk & Co account before using vehicle controls.');
    }
    if (!force && (!currentAuth.cccTokenExpiresAt || currentAuth.cccTokenExpiresAt >= Date.now() + 60_000)) {
      return currentAuth;
    }

    this.refreshInProgress = this.refreshAuthTokens(currentAuth);
    try {
      return await this.refreshInProgress;
    } finally {
      this.refreshInProgress = undefined;
    }
  }

  private async refreshAuthTokens(currentAuth: AuthState): Promise<AuthState> {
    const tokens = await requestJson<TokenResponse>(
      REFRESH_TOKEN_URL,
      'POST',
      { 'content-type': 'application/x-www-form-urlencoded' },
      new URLSearchParams({
        refresh_token: currentAuth.refreshToken,
        grant_type: 'refresh_token',
      }).toString(),
    );
    if (!tokens.access_token || !tokens.refresh_token) {
      throw new LynkCoApiError('Lynk & Co rejected the refresh token. Pair the account again.');
    }

    const cccToken = await this.sendDeviceLogin(tokens.access_token);
    const nextAuth: AuthState = {
      ...currentAuth,
      accessToken: tokens.access_token,
      refreshToken: tokens.refresh_token,
      cccToken,
      cccTokenExpiresAt: this.getExpiryTimestamp(cccToken),
    };
    this.saveAuth(nextAuth);
    return nextAuth;
  }

  private async sendDeviceLogin(accessToken: string): Promise<string> {
    const response = await requestJson<DeviceLoginResponse>(
      DEVICE_LOGIN_URL,
      'POST',
      {
        'content-type': 'application/json',
        'X-Auth-Token': accessToken,
        'api-version': '1',
      },
      JSON.stringify({ deviceUuid: randomUUID(), isLogin: true }),
    );
    if (!response.cccToken) {
      throw new LynkCoApiError('Lynk & Co did not return a vehicle API token.');
    }
    return response.cccToken;
  }

  private async fetchUserVehicles(auth: AuthState): Promise<VehicleSummary[]> {
    const response = await requestJson<VehicleRolesResponse>(
      `${USER_LIFECYCLE_URL}${encodeURIComponent(auth.userId)}/activevehicles`,
      'GET',
      { authorization: `Bearer ${auth.cccToken}` },
    );
    return (response.roles ?? [])
      .filter((role): role is { vin: string } => typeof role.vin === 'string' && role.vin.length > 0)
      .map((role) => ({ vin: role.vin }));
  }

  private async getVehicleUserId(vin: string): Promise<string> {
    const response = await this.authorizedRequest<DriverResponse>(
      `${DELEGATED_DRIVER_URL}${encodeURIComponent(vin)}/drivers`,
      'GET',
      undefined,
      { operation: 'driver lookup' },
    );
    const userId = response.drivers?.find((driver) => typeof driver.userId === 'string')?.userId;
    if (!userId) {
      throw new LynkCoApiError('Lynk & Co did not return a driver ID for this vehicle.');
    }
    return userId;
  }

  private getExpiryTimestamp(token: string): number | undefined {
    try {
      const expiry = getJwtClaims(token).exp;
      return typeof expiry === 'number' ? expiry * 1000 : undefined;
    } catch {
      return undefined;
    }
  }
}
