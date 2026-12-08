export type ToastVariant = "default" | "success" | "danger";

const DURATION = 2000;
const DURATION_SUCCESS = 1700;
const IN_MS = 450;
const OUT_MS = 280;

let showQueue: Promise<void> = Promise.resolve();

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

function holdToast(node: HTMLElement) {
  if (!node.isConnected || node.classList.contains("is-out")) return;
  node.classList.remove("is-in");
  node.classList.add("is-held");
}

function exitToast(node: HTMLElement): Promise<void> {
  if (!node.isConnected) return Promise.resolve();
  if (node.classList.contains("is-out")) {
    return new Promise((resolve) => {
      const check = () => {
        if (!node.isConnected) resolve();
        else window.setTimeout(check, 40);
      };
      check();
    });
  }
  node.classList.remove("is-in", "is-held");
  void node.offsetWidth;
  node.classList.add("is-out");
  return new Promise((resolve) => {
    window.setTimeout(() => {
      node.remove();
      resolve();
    }, OUT_MS);
  });
}

function mountToast(root: HTMLElement, message: string, variant: ToastVariant) {
  const node = document.createElement("span");
  const extra = variant === "default" ? "" : ` WG__toast--${variant}`;
  node.className = `WG__toast${extra}`;
  node.textContent = message;
  root.appendChild(node);
  void node.offsetWidth;
  node.classList.add("is-in");
  window.setTimeout(() => holdToast(node), IN_MS);

  const duration = variant === "success" ? DURATION_SUCCESS : DURATION;
  window.setTimeout(() => {
    void exitToast(node);
  }, duration);
}

export function showToast(message: string, variant: ToastVariant = "default") {
  showQueue = showQueue.then(async () => {
    const root = host();
    const prev = root.firstElementChild as HTMLElement | null;
    if (prev) await exitToast(prev);
    mountToast(root, message, variant);
  });
}