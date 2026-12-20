import { describe, expect, it } from "vitest";
import { happyEndingPhoto, type HappyEndingItem } from "./content";

const photo = (url: string) => ({ url, alt: "Gato" });
const cat = { photos: [photo("/a.jpg"), photo("/b.jpg"), photo("/c.jpg")] } as HappyEndingItem["cat"];

describe("happy ending photo", () => {
  it("shows the photo from the new home when there is one", () => {
    expect(happyEndingPhoto({ cat, happyEnding: { text: "", photo: photo("/casa.jpg"), adopterName: undefined, adopterTown: undefined } }).url).toBe("/casa.jpg");
  });
  it("otherwise the newest photo, not the one from when it was up for adoption", () => {
    expect(happyEndingPhoto({ cat, happyEnding: null }).url).toBe("/c.jpg");
    expect(happyEndingPhoto({ cat: { ...cat, photos: [photo("/so.jpg")] }, happyEnding: null }).url).toBe("/so.jpg");
  });
});
