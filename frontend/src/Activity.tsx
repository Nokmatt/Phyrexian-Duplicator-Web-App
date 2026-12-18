import type { ComponentProps } from "react";

/** Local feedback stays next to the action, including inside modal dialogs. */
export function Activity({ children }: { children: React.ReactNode }) {
  return <span className="activity" role="status"><span className="spinner" aria-hidden="true" />{children}</span>;
}

/** Each source starts with a placeholder, including lazy images on slow connections. */
export function Visual({ src, onError, ...props }: ComponentProps<"img">) {
  return <img {...props} key={src} src={src} data-loading=""
    onLoad={event => event.currentTarget.removeAttribute("data-loading")}
    onError={event => {
      event.currentTarget.removeAttribute("data-loading");
      event.currentTarget.alt ||= "Visuel indisponible";
      onError?.(event);
    }} />;
}
