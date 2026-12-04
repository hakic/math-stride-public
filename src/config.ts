export const FIREBASE_CONFIG = {
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || '',
  appId: import.meta.env.VITE_FIREBASE_APP_ID || '',
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || '',
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY || '',
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || '',
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || '',
  projectNumber: import.meta.env.VITE_FIREBASE_PROJECT_NUMBER || '',
};

export const IS_FIREBASE_CONFIGURED = Boolean(
  FIREBASE_CONFIG.projectId && FIREBASE_CONFIG.apiKey
);

export function getFunctionsBaseUrl(): string {
  const explicit = import.meta.env.VITE_FUNCTIONS_BASE_URL || '';
  if (explicit) return explicit.replace(/\/+$/, '');
  const projectId = import.meta.env.VITE_FIREBASE_PROJECT_ID || '';
  return projectId ? `https://us-central1-${projectId}.cloudfunctions.net` : '';
}

export const STUDENT_ID = import.meta.env.VITE_STUDENT_ID || 'student_1';
export const STUDENT_NAME = import.meta.env.VITE_STUDENT_NAME || 'Student';
export const STUDENT_DISPLAY_NAME =
  import.meta.env.VITE_STUDENT_DISPLAY_NAME || `${STUDENT_NAME} (Grade 5 math)`;

export function getParentEmails(): string[] {
  return (import.meta.env.VITE_PARENT_EMAILS || '')
    .split(',')
    .map((e: string) => e.trim())
    .filter(Boolean);
}
