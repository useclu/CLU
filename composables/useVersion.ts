export default function useVersion() {
  return {
    applicationVersion: import.meta.env.VITE_APP_VERSION || '1.0.0',
    projectMinimumVersion: import.meta.env.VITE_APP_PROJECT_MINIMUM_VERSION || '1.0.0',
  }
}
