import { useEffect } from "react";

/** Tab title from client data (whose profile, whose turn); null leaves the page's own title. */
export function usePageTitle(title: string | null) {
  useEffect(() => {
    if (!title) return;
    const before = document.title;
    document.title = title;
    return () => {
      // the next page may have set its own already
      if (document.title === title) document.title = before;
    };
  }, [title]);
}
