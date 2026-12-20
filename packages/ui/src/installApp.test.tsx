import { act, render, screen } from "@testing-library/react";
import { InstallApp, installWay } from "./components/InstallApp";

const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1";
const ANDROID = "Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36";

function standalone(on: boolean) {
  window.matchMedia = ((q: string) => ({ matches: on && q.includes("standalone"), media: q, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia;
}

describe("InstallApp", () => {
  beforeEach(() => standalone(false));

  it("picks how the device installs", () => {
    expect(installWay(ANDROID, true)).toBe("prompt");
    expect(installWay(ANDROID, false)).toBe("manual");
    expect(installWay(IPHONE, false)).toBe("ios");
    standalone(true);
    expect(installWay(ANDROID, true)).toBe("installed");
  });

  it("shows the steps when the browser has no install button", () => {
    render(<InstallApp appName="Gatil" icon="/icon-192.png" />);
    expect(screen.getByRole("heading", { name: /Instalar «Gatil» no telemóvel/ })).toBeInTheDocument();
    expect(screen.getByText(/Adicionar ao ecrã principal/)).toBeInTheDocument();
  });

  it("offers the browser's install button once it arrives", async () => {
    render(<InstallApp appName="Gatil" icon="/icon-192.png" />);
    const offer = Object.assign(new Event("beforeinstallprompt", { cancelable: true }), { prompt: async () => {}, userChoice: Promise.resolve({ outcome: "accepted" as const }) });
    act(() => { window.dispatchEvent(offer); });
    const button = await screen.findByRole("button", { name: "Instalar app" });
    await act(async () => { button.click(); });
    expect(await screen.findByText(/Pronto!/)).toBeInTheDocument();
  });

  it("hides itself inside the installed app", () => {
    standalone(true);
    const { container } = render(<InstallApp appName="Gatil" icon="/icon-192.png" />);
    expect(container).toBeEmptyDOMElement();
  });
});
