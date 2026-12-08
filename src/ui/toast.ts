export type ToastVariant = "default" | "success" | "danger";

const DURATION = 2000;

function host(): HTMLElement {
  let el = document.getElementById("toast-root");
  if (!el) {
    el = document.createElement("div");
    el.id = "toast-root";
    el.className = "WG__toast-host";
    el.setAttribute("aria-live", "polite");
    document.body.appendChild(el);
  }
  return el;
}

export function showToast(message: string, variant: ToastVariant = "default") {
  const root = host();
  const node = document.createElement("span");
  const extra = variant === "default" ? "" : ` WG__toast--${variant}`;
  node.className = `WG__toast${extra}`;
  node.textContent = message;
  root.replaceChildren(node);
  void node.offsetWidth;
  node.classList.add("is-in");
  window.setTimeout(() => {
    if (node.parentElement !== root) return;
    node.classList.remove("is-in");
    node.classList.add("is-out");
    window.setTimeout(() => node.remove(), 300);
  }, DURATION);
}
