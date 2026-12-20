import { describe, expect, it } from "vitest";
import { happyEndingPhoto, profilePhotos, type HappyEndingItem } from "./content";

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

describe("photos on a cat's page", () => {
  it("keeps the team's order while the cat waits for a family", () => {
    expect(profilePhotos({ ...cat, status: "para-adocao", happyEnding: undefined }).map((p) => p.url)).toEqual(["/a.jpg", "/b.jpg", "/c.jpg"]);
  });
  it("opens an adopted cat's page on the new-home photo, then the newest", () => {
    const happyEnding = { text: "", photo: photo("/casa.jpg"), adopterName: undefined, adopterTown: undefined };
    expect(profilePhotos({ ...cat, status: "adotado", happyEnding }).map((p) => p.url)).toEqual(["/casa.jpg", "/c.jpg", "/b.jpg", "/a.jpg"]);
    expect(profilePhotos({ ...cat, status: "adotado", happyEnding: undefined }).map((p) => p.url)).toEqual(["/c.jpg", "/b.jpg", "/a.jpg"]);
  });
});
