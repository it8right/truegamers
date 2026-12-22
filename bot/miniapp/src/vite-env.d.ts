/// <reference types="vite/client" />

interface TelegramWebAppContact {
  contact: {
    phone_number: string;
    user_id?: number;
    first_name?: string;
    last_name?: string;
  };
  responseUnsafe?: {
    auth_date?: string;
    hash?: string;
    contact?: {
      phone_number: string;
      user_id: number;
      first_name?: string;
      last_name?: string;
    };
  };
}

interface TelegramWebApp {
  initData: string;
  initDataUnsafe: {
    user?: { id: number; username?: string; photo_url?: string };
    start_param?: string;
  };
  ready: () => void;
  expand: () => void;
  themeParams: Record<string, string>;
  MainButton: {
    text: string;
    color: string;
    textColor: string;
    isVisible: boolean;
    show: () => void;
    hide: () => void;
    enable: () => void;
    disable: () => void;
    setText: (t: string) => void;
    onClick: (cb: () => void) => void;
    offClick: (cb: () => void) => void;
    showProgress: (leaveActive?: boolean) => void;
    hideProgress: () => void;
  };
  HapticFeedback?: {
    notificationOccurred: (type: "error" | "success" | "warning") => void;
    impactOccurred: (style: "light" | "medium" | "heavy") => void;
  };
  requestContact: (cb: (shared: boolean, response?: TelegramWebAppContact) => void) => void;
  openTelegramLink: (url: string) => void;
}

interface Window {
  Telegram?: { WebApp: TelegramWebApp };
}

interface ImportMetaEnv {
  readonly VITE_API_URL: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}