import type { App, ServiceAccount } from 'firebase-admin/app';
import { cert, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';

export const getFirebaseApp = (): App => {
  const [existing] = getApps();
  if (existing)
    return existing;

  const serviceAccount = JSON.parse(
    process.env.FB_SERVICE_ACCOUNT as string,
  ) as ServiceAccount;
  return initializeApp({
    credential: cert(serviceAccount),
  });
};

export const getFirebaseAuth = (): ReturnType<typeof getAuth> => {
  const app = getFirebaseApp();
  return getAuth(app);
};
