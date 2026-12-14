export function isTrainingPath(pathname: string): boolean {
  return (
    pathname === "/workouts" ||
    pathname.startsWith("/workouts/") ||
    pathname === "/programs" ||
    pathname.startsWith("/programs/") ||
    pathname === "/exercises" ||
    pathname.startsWith("/exercises/")
  );
}

export function isProgressPath(pathname: string): boolean {
  return (
    pathname === "/history" ||
    pathname.startsWith("/history/") ||
    pathname === "/body" ||
    pathname.startsWith("/body/") ||
    pathname === "/raporty" ||
    pathname.startsWith("/raporty/") ||
    pathname === "/analiza" ||
    pathname.startsWith("/analiza/")
  );
}

export function isMorePath(pathname: string): boolean {
  return (
    pathname === "/settings" ||
    pathname.startsWith("/settings/") ||
    pathname === "/sen" ||
    pathname.startsWith("/sen/") ||
    pathname === "/nawodnienie" ||
    pathname.startsWith("/nawodnienie/")
  );
}

export function isImmersivePath(pathname: string): boolean {
  return /\/workouts\/\d+\/session(?:\/|$)/.test(pathname) || pathname.includes("/print");
}
