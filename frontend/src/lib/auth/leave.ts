type Router = { replace(href: string): void; refresh(): void };

/**
 * Goes to a page after the account changed. The Back button must not bring back a private page of the account before
 * from the router's memory (#645, #648). The memory is emptied only once this page is left: its links would be read
 * again for the account that is there now.
 */
export async function leaveTo(router: Router, href: string) {
  const from = window.location.pathname;
  router.replace(href);
  for (let i = 0; i < 50 && window.location.pathname === from; i++)
    await new Promise((r) => setTimeout(r, 100));
  router.refresh();
}
