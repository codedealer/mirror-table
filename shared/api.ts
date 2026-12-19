// Shared by the browser and Nitro; keep this independent of canvas and DOM types.
export interface AccessTokenReturnType {
  accessToken?: string;
  expiry?: number;
  valid: boolean;
  reason?: string;
  needsConsent?: boolean;
}

export const isObject = (obj: unknown): obj is Record<string, unknown> => {
  return !!obj && typeof obj === 'object';
};

export interface GapiErrorResponseResult {
  error: {
    code: number;
    message: string;
    errors: {
      domain: string;
      reason: string;
      message: string;
    };
  };
}

export const isGapiErrorResponseResult = (obj: unknown): obj is GapiErrorResponseResult => {
  return isObject(obj) && 'error' in obj && isObject(obj.error);
};
