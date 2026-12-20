import type { StockItem, StockMove } from "@gn/domain";
import type { Appointment, CareAlert, CareNotificationPrefs, CareTask, CatCare, Dose, Medication, VisitNote } from "@gn/domain";
import type { FosterPlacement, Shift, SponsorLetter, Sponsorship, StoredFosterApplication } from "@gn/domain";
import type { Product, ShopOrder, ShopSettings, ShopSpending, StoredItemDonation } from "@gn/domain";
import type { CatAlertSent, CatAlertSubscriber } from "@gn/domain";
import type { ChatLedger, ConfirmationTemplates, InstagramInbox, SocialRules } from "@gn/domain";
import type { AdoptionInterest, Cat, Impact, NewsletterSignup, Page, Partner, PartnerApplication, Post, Promotion, Redirect, SeoSettings } from "@gn/domain";

export type StoredAdoptionInterest = AdoptionInterest & { id: string; receivedAt: string };
export type StoredPartnerApplication = PartnerApplication & { id: string; receivedAt: string };

/** Storage port. The API only talks to this interface. */
export interface ContentRepository {
  listCats(): Promise<Cat[]>;
  getCatBySlug(slug: string): Promise<Cat | undefined>;
  getCat(id: string): Promise<Cat | undefined>;
  saveCat(cat: Cat): Promise<Cat>;

  listPages(): Promise<Page[]>;
  getPage(id: string): Promise<Page | undefined>;
  savePage(page: Page): Promise<Page>;

  listPosts(): Promise<Post[]>;
  getPost(id: string): Promise<Post | undefined>;
  getPostBySlug(slug: string): Promise<Post | undefined>;
  savePost(post: Post): Promise<Post>;
  deletePost(id: string): Promise<void>;

  listPartners(): Promise<Partner[]>;
  getPartner(id: string): Promise<Partner | undefined>;
  savePartner(partner: Partner): Promise<Partner>;
  savePartnerApplication(application: StoredPartnerApplication): Promise<void>;
  listPartnerApplications(): Promise<StoredPartnerApplication[]>;

  saveAdoptionInterest(interest: StoredAdoptionInterest): Promise<void>;
  listAdoptionInterests(): Promise<StoredAdoptionInterest[]>;

  getImpact(): Promise<Impact>;
  saveImpact(impact: Impact): Promise<Impact>;
  saveNewsletterSignup(signup: NewsletterSignup & { subscribedAt: string }): Promise<void>;
  listNewsletterSignups(): Promise<(NewsletterSignup & { subscribedAt: string })[]>;
  /** Unsubscribe. Unknown addresses are ignored. */
  deleteNewsletterSignup(email: string): Promise<void>;

  /** "Avisem-me quando chegarem gatos" sign-ups (email and device notifications). Oldest first. */
  listCatAlertSubscribers(): Promise<CatAlertSubscriber[]>;
  getCatAlertSubscriber(id: string): Promise<CatAlertSubscriber | undefined>;
  findCatAlertSubscriber(by: { email: string } | { endpoint: string }): Promise<CatAlertSubscriber | undefined>;
  saveCatAlertSubscriber(s: CatAlertSubscriber): Promise<CatAlertSubscriber>;
  deleteCatAlertSubscriber(id: string): Promise<void>;
  /** Cats already announced, newest first. */
  listCatAlertsSent(): Promise<CatAlertSent[]>;
  getCatAlertSent(catId: string): Promise<CatAlertSent | undefined>;
  saveCatAlertSent(a: CatAlertSent): Promise<void>;

  /** Social network publications (events, help requests, cats), soonest first. */
  listPromotions(): Promise<Promotion[]>;
  getPromotion(id: string): Promise<Promotion | undefined>;
  /** By what it is about: the post id for events and help requests, "gato-novo:<cat id>" and so on. */
  getPromotionBySource(key: string): Promise<Promotion | undefined>;
  /** The automatic publication triggers (Redes sociais › Gatilhos); defaults until a manager saves them. */
  getSocialRules(): Promise<SocialRules>;
  saveSocialRules(rules: SocialRules): Promise<SocialRules>;
  /** What was already imported from the team's WhatsApp group (Gestão › Importar do WhatsApp). */
  getChatLedger(): Promise<ChatLedger>;
  saveChatLedger(ledger: ChatLedger): Promise<ChatLedger>;
  /** Cat drafts made from the association's Instagram posts, waiting for the team (Gatos › Do Instagram). */
  /** The automatic "recebemos o seu pedido" emails (defaults filled in). */
  getConfirmationTemplates(): Promise<ConfirmationTemplates>;
  saveConfirmationTemplates(t: ConfirmationTemplates): Promise<ConfirmationTemplates>;
  getInstagramInbox(): Promise<InstagramInbox>;
  saveInstagramInbox(inbox: InstagramInbox): Promise<InstagramInbox>;
  savePromotion(p: Promotion): Promise<Promotion>;

  listShifts(range?: { from?: string; to?: string }): Promise<Shift[]>;
  getShift(id: string): Promise<Shift | undefined>;
  saveShifts(shifts: Shift[]): Promise<void>;
  deleteShift(id: string): Promise<void>;
  listFosterPlacements(): Promise<FosterPlacement[]>;
  saveFosterPlacement(p: FosterPlacement): Promise<FosterPlacement>;
  /** "Quero ser família temporária" requests. Newest first. */
  listFosterApplications(): Promise<StoredFosterApplication[]>;
  saveFosterApplication(a: StoredFosterApplication): Promise<StoredFosterApplication>;
  listSponsorships(): Promise<Sponsorship[]>;
  saveSponsorship(s: Sponsorship): Promise<Sponsorship>;
  /** Letters from the team to a cat's godparents. Newest first. */
  listSponsorLetters(catSlug?: string): Promise<SponsorLetter[]>;
  saveSponsorLetter(l: SponsorLetter): Promise<SponsorLetter>;

  // Loja solidária
  listProducts(): Promise<Product[]>;
  getProduct(id: string): Promise<Product | undefined>;
  getProductBySlug(slug: string): Promise<Product | undefined>;
  /** Saves several at once (an order changes the stock of each article in it). */
  saveProducts(products: Product[]): Promise<void>;
  /** Newest first. */
  listShopOrders(): Promise<ShopOrder[]>;
  getShopOrder(id: string): Promise<ShopOrder | undefined>;
  saveShopOrder(o: ShopOrder): Promise<ShopOrder>;
  listShopSpending(): Promise<ShopSpending[]>;
  saveShopSpending(s: ShopSpending): Promise<ShopSpending>;
  deleteShopSpending(id: string): Promise<void>;
  /** "Quero doar artigos para a loja" offers. Newest first. */
  listItemDonations(): Promise<StoredItemDonation[]>;
  saveItemDonation(d: StoredItemDonation): Promise<StoredItemDonation>;
  getShopSettings(): Promise<ShopSettings>;
  saveShopSettings(s: ShopSettings): Promise<ShopSettings>;

  getSeoSettings(): Promise<SeoSettings>;
  saveSeoSettings(settings: SeoSettings): Promise<SeoSettings>;

  listRedirects(): Promise<Redirect[]>;
  saveRedirect(redirect: Redirect): Promise<Redirect>;
  deleteRedirect(id: string): Promise<void>;

  // Cuidados (team only)
  listCatCare(): Promise<CatCare[]>;
  getCatCare(catId: string): Promise<CatCare | undefined>;
  saveCatCare(care: CatCare): Promise<CatCare>;
  listMedications(catId?: string): Promise<Medication[]>;
  getMedication(id: string): Promise<Medication | undefined>;
  saveMedication(m: Medication): Promise<Medication>;
  listDoses(range: { from: string; to: string }): Promise<Dose[]>;
  saveDose(d: Dose): Promise<Dose>;
  deleteDose(id: string): Promise<void>;
  listAppointments(catId?: string): Promise<Appointment[]>;
  getAppointment(id: string): Promise<Appointment | undefined>;
  saveAppointment(a: Appointment): Promise<Appointment>;
  listVisitNotes(catId?: string): Promise<VisitNote[]>;
  saveVisitNote(n: VisitNote): Promise<VisitNote>;
  /** Newest first. */
  listCareAlerts(opts?: { since?: string; catId?: string; limit?: number }): Promise<CareAlert[]>;
  saveCareAlert(a: CareAlert): Promise<CareAlert>;
  /** Help requests ("Não consigo dar"). Newest first. */
  listCareTasks(filter?: { status?: CareTask["status"][] }): Promise<CareTask[]>;
  getCareTask(id: string): Promise<CareTask | undefined>;
  saveCareTask(t: CareTask): Promise<CareTask>;
  /** Each volunteer's notification settings, by account id. */
  getCarePrefs(accountId: string): Promise<CareNotificationPrefs | undefined>;
  saveCarePrefs(accountId: string, prefs: CareNotificationPrefs): Promise<CareNotificationPrefs>;

  /** Gatil stock: articles and every change of quantity. */
  listStockItems(): Promise<StockItem[]>;
  getStockItem(id: string): Promise<StockItem | undefined>;
  saveStockItem(item: StockItem): Promise<StockItem>;
  deleteStockItem(id: string): Promise<void>;
  /** Newest first. */
  listStockMoves(opts?: { itemId?: string; limit?: number }): Promise<StockMove[]>;
  addStockMove(move: StockMove): Promise<StockMove>;
}

export const CONTENT_REPOSITORY = Symbol("ContentRepository");
