import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import axe from "axe-core";
import { Shell } from "../src/App";
import { adjustPhoto } from "../src/components/PhotoManager";
import { resized, zoomed } from "../src/components/PhotoEditor";
import { fakeApi } from "./fakeApi";

// jsdom cannot draw on a canvas: the crop itself is checked in the browser (screenshots), here only what is sent.
vi.mock("../src/lib/photos", async (orig) => ({ ...(await orig<typeof import("../src/lib/photos")>()), cropPhoto: vi.fn(async () => ({ type: "image/jpeg", data: "Y3JvcA==" })) }));

const today = new Date("2026-11-02T09:00:00.000Z");

describe("Recortar e centrar", () => {
  it("moves one corner and keeps the opposite one, also with a locked shape", () => {
    expect(resized({ x: 0, y: 0, w: 100, h: 100 }, "se", -50, -20)).toEqual({ x: 0, y: 0, w: 50, h: 80 });
    expect(resized({ x: 10, y: 10, w: 50, h: 50 }, "nw", 10, 10)).toEqual({ x: 20, y: 20, w: 40, h: 40 });
    // A square on a 4:3 photo is 75% wide for every 100% high.
    expect(resized({ x: 0, y: 0, w: 75, h: 100 }, "se", -30, 0, 0.75)).toEqual({ x: 0, y: 0, w: 45, h: 60 });
    // Never smaller than the minimum, never out of the photo.
    expect(resized({ x: 0, y: 0, w: 50, h: 50 }, "se", -90, 90)).toEqual({ x: 0, y: 0, w: 12, h: 100 });
  });

  it("zooms in and out around the middle of the frame, never past the photo", () => {
    expect(zoomed({ x: 0, y: 0, w: 100, h: 100 }, 0.5)).toEqual({ x: 25, y: 25, w: 50, h: 50 });
    expect(zoomed({ x: 0, y: 0, w: 50, h: 50 }, 1.25)).toEqual({ x: 0, y: 0, w: 62.5, h: 62.5 });
    expect(zoomed({ x: 25, y: 25, w: 80, h: 60 }, 2)).toEqual({ x: 0, y: 17.5, w: 100, h: 75 });
    expect(zoomed({ x: 40, y: 40, w: 15, h: 15 }, 0.5)).toEqual({ x: 41.5, y: 41.5, w: 12, h: 12 });
  });

  it("uploads a cropped copy, keeps the whole photo, and goes back to it when the crop is undone", async () => {
    const upload = vi.fn(async () => "/uploads/cortada.jpg");
    const photo = { url: "/fotos/mia.jpg", alt: "Mia" };
    const cropped = await adjustPhoto(photo, { crop: { x: 10, y: 0, w: 60, h: 80 }, focus: { x: 40, y: 30 } }, upload);
    expect(cropped).toEqual({ url: "/uploads/cortada.jpg", alt: "Mia", original: "/fotos/mia.jpg", crop: { x: 10, y: 0, w: 60, h: 80 }, focus: { x: 40, y: 30 } });
    // Only the centre changes: no new upload.
    const moved = await adjustPhoto(cropped, { crop: { x: 10, y: 0, w: 60, h: 80 }, focus: { x: 50, y: 50 } }, upload);
    expect(moved).toEqual({ url: "/uploads/cortada.jpg", alt: "Mia", original: "/fotos/mia.jpg", crop: { x: 10, y: 0, w: 60, h: 80 } });
    expect(upload).toHaveBeenCalledTimes(1);
    expect(await adjustPhoto(cropped, { crop: { x: 0, y: 0, w: 100, h: 100 }, focus: { x: 50, y: 20 } }, upload)).toEqual({ url: "/fotos/mia.jpg", alt: "Mia", focus: { x: 50, y: 20 } });
  });

  it("crops a cat's photo to a square, picks the centre, and saves both on the cat", async () => {
    const user = userEvent.setup();
    const api = fakeApi(today);
    const { container } = render(<MemoryRouter initialEntries={["/gatos"]}><Shell api={api} today={today} /></MemoryRouter>);
    await user.click(await screen.findByRole("button", { name: "Editar Carvão" }));
    const first = screen.getByRole("listitem", { name: "Fotografia 1" });
    await user.click(within(first).getByRole("button", { name: /Recortar e centrar/ }));

    const dialog = await screen.findByRole("dialog", { name: "Recortar e centrar a fotografia 1" });
    // The photo loads: 400 × 300 px.
    const img = dialog.querySelector<HTMLImageElement>(".photo-editor__stage > img")!;
    Object.defineProperty(img, "naturalWidth", { value: 400 });
    Object.defineProperty(img, "naturalHeight", { value: 300 });
    fireEvent.load(img);

    expect(within(dialog).getByRole("button", { name: /Afastar/ })).toBeDisabled();
    await user.click(within(dialog).getByRole("button", { name: "Quadrada" }));
    expect(within(dialog).getByRole("button", { name: "Quadrada" })).toHaveAttribute("aria-pressed", "true");
    // The crop can be moved with the arrow keys too.
    within(dialog).getByRole("group", { name: /Recorte/ }).focus();
    await user.keyboard("{ArrowLeft}");

    await user.click(within(dialog).getByRole("button", { name: "Seguinte: escolher o centro" }));
    expect(within(dialog).getByText("Assim vai aparecer:")).toBeInTheDocument();
    expect(within(dialog).getByText("Lista de gatos")).toBeInTheDocument();
    within(dialog).getByRole("slider", { name: /Centro da fotografia/ }).focus();
    await user.keyboard("{ArrowUp}{ArrowUp}{ArrowUp}{ArrowUp}{ArrowUp}");
    expect(await axe.run(dialog, { rules: { "color-contrast": { enabled: false }, region: { enabled: false } } }).then((r) => r.violations.map((v) => v.id))).toEqual([]);
    await user.click(within(dialog).getByRole("button", { name: "Guardar" }));

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(api.uploadPhoto).toHaveBeenCalledWith({ type: "image/jpeg", data: "Y3JvcA==" });
    expect(container.querySelector(".photos__media img")).toHaveStyle({ objectPosition: "52.7% 40%" });
    await user.click(screen.getByRole("button", { name: "Guardar gato" }));
    await screen.findByRole("button", { name: "Adicionar gato" });
    const carvao = (await api.cats()).find((c) => c.name === "Carvão")!;
    expect(carvao.photos[0]).toMatchObject({ url: "/demo/novo-1.jpg", original: "/fotos/gato-preto-branco-betty.webp", crop: { x: 10.5, y: 0, w: 75, h: 100 }, focus: { x: 52.7, y: 40 } }); // the centre stays on the same spot of the photo when the crop moves
  });

  it("makes adding several photos at once obvious, and says how many were added", async () => {
    const user = userEvent.setup();
    const api = fakeApi(today);
    render(<MemoryRouter initialEntries={["/gatos"]}><Shell api={api} today={today} /></MemoryRouter>);
    await user.click(await screen.findByRole("button", { name: "Editar Carvão" }));
    expect(screen.getByText(/várias de uma vez/)).toBeInTheDocument();
    const files = [1, 2, 3].map((n) => new File([new Uint8Array([0xff, 0xd8, 0xff, 0xe0])], `f${n}.jpg`, { type: "image/jpeg" }));
    await user.upload(screen.getByLabelText("Escolher fotografias para adicionar"), files);
    expect(await screen.findByText("3 fotografias adicionadas.")).toBeInTheDocument();
    expect(screen.getByRole("listitem", { name: "Fotografia 4" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Adicionar mais fotografias/ })).toBeInTheDocument();
  });

  it("crops the photo of a social post with a preview of the feed and the stories, without a centre step", async () => {
    const user = userEvent.setup();
    const api = fakeApi(today);
    const { container } = render(<MemoryRouter initialEntries={["/promocao"]}><Shell api={api} today={today} /></MemoryRouter>);
    await user.click(await screen.findByRole("button", { name: /Rever e aprovar Open Day/ }));
    await user.upload(container.querySelector<HTMLInputElement>('input[type="file"]')!, new File(["x"], "open-day.jpg", { type: "image/jpeg" }));
    await user.click(await screen.findByRole("button", { name: "Recortar e centrar" }));
    const dialog = await screen.findByRole("dialog");
    const img = dialog.querySelector<HTMLImageElement>(".photo-editor__stage > img")!;
    Object.defineProperty(img, "naturalWidth", { value: 300 });
    Object.defineProperty(img, "naturalHeight", { value: 400 });
    fireEvent.load(img);
    expect(within(dialog).getByText("Story")).toBeInTheDocument();
    expect(within(dialog).queryByRole("button", { name: /Centrar/ })).not.toBeInTheDocument();
    await user.click(within(dialog).getByRole("button", { name: "Quadrada" }));
    await user.click(within(dialog).getByRole("button", { name: "Guardar" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(api.uploadPhoto).toHaveBeenLastCalledWith({ type: "image/jpeg", data: "Y3JvcA==" });
  });
});
