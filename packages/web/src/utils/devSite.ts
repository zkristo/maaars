/** Dev mode exists on the dev site and on a local dev server, never on the live site. */
export function isDevSite(): boolean {
  return import.meta.env.DEV || window.location.pathname.split('/').includes('dev');
}
