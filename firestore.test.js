const {
  initializeTestEnvironment,
  assertFails,
  assertSucceeds,
} = require("@firebase/rules-unit-testing");
const { test, before, after, beforeEach } = require("node:test");
const fs = require("node:fs");

let testEnv;
const PROJECT_ID = process.env.GCP_PROJECT || "demo-no-project";
const [emulatorHost, emulatorPortStr] = (process.env.FIRESTORE_EMULATOR_HOST || "127.0.0.1:8085").split(":");
const emulatorPort = parseInt(emulatorPortStr, 10);

const CEO_UID = "ceo_gideon_uid";
const CEO_EMAIL = "agchu30@gmail.com";
const SELLER_UID = "seller_pauline_uid";
const BUYER_UID = "buyer_marc_uid";
const ATTACKER_UID = "attacker_uid";

const SERVER_TS = new Date();

before(async () => {
  const rules = fs.readFileSync("./firestore.rules", "utf8");
  testEnv = await initializeTestEnvironment({
    projectId: PROJECT_ID,
    firestore: {
      rules,
      host: emulatorHost,
      port: emulatorPort,
    },
  });
});

after(async () => {
  if (testEnv) {
    await testEnv.cleanup();
  }
});

beforeEach(async () => {
  if (testEnv) {
    await testEnv.clearFirestore();
  }
});

function ceoDb() {
  return testEnv.authenticatedContext(CEO_UID, {
    email: CEO_EMAIL,
    email_verified: true,
  }).firestore();
}

function spoofedCeoDb() {
  return testEnv.authenticatedContext(ATTACKER_UID, {
    email: CEO_EMAIL,
    email_verified: false,
  }).firestore();
}

function sellerDb() {
  return testEnv.authenticatedContext(SELLER_UID, {
    email: "pauline@seller.cm",
    email_verified: true,
  }).firestore();
}

function buyerDb() {
  return testEnv.authenticatedContext(BUYER_UID, {
    email: "marc@buyer.cm",
    email_verified: true,
  }).firestore();
}

function baseListing(overrides = {}) {
  return {
    sellerUid: SELLER_UID,
    sellerName: "Pauline Etoga",
    sellerEmail: "pauline@seller.cm",
    sellerPhone: "+237677112233",
    title: "500 m2 Titled Land in Kribi",
    description: "Surveyed residential plot with paved road access.",
    category: "LAND",
    priceXaf: 18000000,
    location: "Kribi",
    specs: "500 m2 - Titre Foncier",
    imageUri: "drawable://img_land_estate",
    isOwnerListing: false,
    approvalStatus: "PENDING_APPROVAL",
    paymentStatus: "PAYMENT_SUBMITTED",
    paymentMethod: "MTN Mobile Money (+237 676 831 188)",
    paymentReference: "MP261119.0930.A44120",
    payerPhone: "+237677112233",
    listingFeeXaf: 15000,
    commissionRatePercent: 5,
    adminNotes: "",
    createdAt: SERVER_TS,
    updatedAt: SERVER_TS,
    ...overrides,
  };
}

test("Unauthenticated caller cannot read users, listings, or escrow_transactions", async () => {
  const unauth = testEnv.unauthenticatedContext().firestore();
  await assertFails(unauth.collection("users").doc(SELLER_UID).get());
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    await ctx.firestore().collection("listings").doc("private_listing").set(baseListing());
  });
  await assertFails(unauth.collection("listings").doc("private_listing").get());
  await assertFails(unauth.collection("escrow_transactions").get());
});

test("Seller registration succeeds for USER role, blocks OWNER_ADMIN self-escalation, and blocks cross-user PII read", async () => {
  const sDb = sellerDb();
  await assertSucceeds(
    sDb.collection("users").doc(SELLER_UID).set({
      userId: SELLER_UID,
      fullName: "Pauline Etoga",
      email: "pauline@seller.cm",
      phone: "+237677112233",
      role: "USER",
      createdAt: SERVER_TS,
      updatedAt: SERVER_TS,
    })
  );

  await assertFails(
    buyerDb().collection("users").doc(BUYER_UID).set({
      userId: BUYER_UID,
      fullName: "Fake Admin",
      email: "marc@buyer.cm",
      phone: "+237690000000",
      role: "OWNER_ADMIN",
      createdAt: SERVER_TS,
      updatedAt: SERVER_TS,
    })
  );

  // Buyer cannot read Seller's PII document
  await assertFails(buyerDb().collection("users").doc(SELLER_UID).get());
  // CEO agchu30@gmail.com CAN read Seller profile
  await assertSucceeds(ceoDb().collection("users").doc(SELLER_UID).get());
});

test("Verified CEO can read advertising orders and membership applications; customers cannot read other users' records", async () => {
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    await ctx.firestore().collection("advertisingOrders").doc("order_1").set({
      userId: SELLER_UID, packageName: "Basic Boost", amountXaf: 2000,
      status: "PAYMENT_SUBMITTED"
    });
    await ctx.firestore().collection("membershipApplications").doc("membership_1").set({
      userId: SELLER_UID, plan: "Bronze", amountXaf: 3000,
      membershipStatus: "PENDING_PAYMENT"
    });
  });

  // CEO dashboard uses unfiltered collection reads for its management lists.
  await assertSucceeds(ceoDb().collection("advertisingOrders").get());
  await assertSucceeds(ceoDb().collection("membershipApplications").get());

  // A normal signed-in customer cannot list everyone else's payment records.
  await assertFails(buyerDb().collection("advertisingOrders").get());
  await assertFails(buyerDb().collection("membershipApplications").get());
});

test("Approved community posts are public; pending posts remain private", async () => {
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    await ctx.firestore().collection("communityPosts").doc("approved_post").set({
      authorUid: SELLER_UID, status: "APPROVED", message: "Public community post"
    });
    await ctx.firestore().collection("communityPosts").doc("pending_post").set({
      authorUid: SELLER_UID, status: "PENDING", message: "Private pending post"
    });
  });

  const publicDb = testEnv.unauthenticatedContext().firestore();
  await assertSucceeds(
    publicDb.collection("communityPosts").where("status", "==", "APPROVED").get()
  );
  await assertFails(
    publicDb.collection("communityPosts").where("status", "==", "PENDING").get()
  );
  await assertSucceeds(
    sellerDb().collection("communityPosts").where("authorUid", "==", SELLER_UID).get()
  );
  await assertSucceeds(
    ceoDb().collection("communityPosts").where("status", "==", "PENDING").get()
  );
});

test("Email spoofing with unverified email_verified=false is rejected for CEO admin operations", async () => {
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    await ctx.firestore().collection("listings").doc("listing_1").set(baseListing());
  });

  await assertFails(
    spoofedCeoDb().collection("listings").doc("listing_1").update({
      approvalStatus: "APPROVED",
      paymentStatus: "PAYMENT_VERIFIED",
      adminNotes: "Spoofed",
      updatedAt: SERVER_TS,
    })
  );
});

test("Seller cannot self-approve advert; only CEO agchu30@gmail.com can approve after MTN MoMo payment", async () => {
  const sDb = sellerDb();
  // Seller cannot create pre-approved listing
  await assertFails(
    sDb.collection("listings").doc("listing_bad").set(
      baseListing({ approvalStatus: "APPROVED", isOwnerListing: true })
    )
  );

  // Seller creates pending listing with MTN MoMo ref
  await assertSucceeds(sDb.collection("listings").doc("listing_land").set(baseListing()));

  // Seller cannot approve their own listing
  await assertFails(
    sDb.collection("listings").doc("listing_land").update({
      approvalStatus: "APPROVED",
      paymentStatus: "PAYMENT_VERIFIED",
      updatedAt: SERVER_TS,
    })
  );

  // Buyer cannot list pending adverts without filter matching APPROVED
  await assertFails(buyerDb().collection("listings").get());
  await assertFails(buyerDb().collection("listings").doc("listing_land").get());

  // CEO cannot make an advert public while its payment is still unverified.
  await assertFails(
    ceoDb().collection("listings").doc("listing_land").update({
      approvalStatus: "APPROVED",
      updatedAt: SERVER_TS,
    })
  );

  // CEO agchu30@gmail.com verifies payment & approves advert
  await assertSucceeds(
    ceoDb().collection("listings").doc("listing_land").update({
      approvalStatus: "APPROVED",
      paymentStatus: "PAYMENT_VERIFIED",
      adminNotes: "Payment verified & approved by CEO LAGCHU LAGCHU GIDEON",
      updatedAt: SERVER_TS,
    })
  );

  // Now Buyer can query approved listings and read listing_land
  await assertSucceeds(
    buyerDb().collection("listings").where("approvalStatus", "==", "APPROVED").get()
  );
  await assertSucceeds(buyerDb().collection("listings").doc("listing_land").get());
});

test("Escrow transaction enforces 5% partner shop commission math and buyer/admin isolation", async () => {
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    await ctx.firestore().collection("listings").doc("listing_prod").set(
      baseListing({
        category: "ELECTRONICS",
        title: "Solar Inverter 5kVA",
        priceXaf: 1000000,
        approvalStatus: "APPROVED",
        paymentStatus: "PAYMENT_VERIFIED",
        commissionRatePercent: 5,
      })
    );
    await ctx.firestore().collection("listings").doc("listing_prod_fraction").set(
      baseListing({
        category: "ELECTRONICS",
        title: "Solar Inverter 5kVA",
        priceXaf: 1000001,
        approvalStatus: "APPROVED",
        paymentStatus: "PAYMENT_VERIFIED",
        commissionRatePercent: 5,
      })
    );
  });

  // Invalid commission math (sum != amountXaf) must fail
  await assertFails(
    buyerDb().collection("escrow_transactions").doc("tx_bad").set({
      referenceCode: "GGM-112233",
      listingId: "listing_prod",
      listingTitle: "Solar Inverter 5kVA",
      listingCategory: "ELECTRONICS",
      amountXaf: 1000000,
      commissionRatePercent: 5,
      commissionXaf: 10000,
      netSellerPayoutXaf: 950000,
      buyerUid: BUYER_UID,
      buyerName: "Marc Talla",
      buyerEmail: "marc@buyer.cm",
      buyerPhone: "+237690112233",
      sellerUid: SELLER_UID,
      sellerName: "Pauline Etoga",
      sellerPhone: "+237677112233",
      paymentChannel: "MTN Mobile Money (+237 676 831 188)",
      buyerPaymentRef: "MP261119.1200.B99110",
      escrowStatus: "ESCROW_PENDING_VERIFY",
      deliveryNote: "Awaiting confirmation",
      createdAt: SERVER_TS,
      updatedAt: SERVER_TS,
    })
  );

  // A balanced split with the correct declared rate but wrong fee amount must fail.
  await assertFails(
    buyerDb().collection("escrow_transactions").doc("tx_wrong_fee").set({
      referenceCode: "GGM-884424",
      listingId: "listing_prod",
      listingTitle: "Solar Inverter 5kVA",
      listingCategory: "ELECTRONICS",
      amountXaf: 1000000,
      commissionRatePercent: 5,
      commissionXaf: 40000,
      netSellerPayoutXaf: 960000,
      buyerUid: BUYER_UID,
      buyerName: "Marc Talla",
      buyerEmail: "marc@buyer.cm",
      buyerPhone: "+237690112233",
      sellerUid: SELLER_UID,
      sellerName: "Pauline Etoga",
      sellerPhone: "+237677112233",
      paymentChannel: "MTN Mobile Money (+237 676 831 188)",
      buyerPaymentRef: "MP261119.1200.B99112",
      escrowStatus: "ESCROW_PENDING_VERIFY",
      deliveryNote: "Awaiting confirmation",
      createdAt: SERVER_TS,
      updatedAt: SERVER_TS,
    })
  );

  // A mathematically balanced split with the wrong commission percentage must fail.
  await assertFails(
    buyerDb().collection("escrow_transactions").doc("tx_wrong_rate").set({
      referenceCode: "GGM-884423",
      listingId: "listing_prod",
      listingTitle: "Solar Inverter 5kVA",
      listingCategory: "ELECTRONICS",
      amountXaf: 1000000,
      commissionRatePercent: 4,
      commissionXaf: 50000,
      netSellerPayoutXaf: 950000,
      buyerUid: BUYER_UID,
      buyerName: "Marc Talla",
      buyerEmail: "marc@buyer.cm",
      buyerPhone: "+237690112233",
      sellerUid: SELLER_UID,
      sellerName: "Pauline Etoga",
      sellerPhone: "+237677112233",
      paymentChannel: "MTN Mobile Money (+237 676 831 188)",
      buyerPaymentRef: "MP261119.1200.B99111",
      escrowStatus: "ESCROW_PENDING_VERIFY",
      deliveryNote: "Awaiting confirmation",
      createdAt: SERVER_TS,
      updatedAt: SERVER_TS,
    })
  );

  // Valid 5% commission (50,000 commission + 950,000 net = 1,000,000) succeeds
  await assertSucceeds(
    buyerDb().collection("escrow_transactions").doc("tx_valid").set({
      referenceCode: "GGM-884422",
      listingId: "listing_prod",
      listingTitle: "Solar Inverter 5kVA",
      listingCategory: "ELECTRONICS",
      amountXaf: 1000000,
      commissionRatePercent: 5,
      commissionXaf: 50000,
      netSellerPayoutXaf: 950000,
      buyerUid: BUYER_UID,
      buyerName: "Marc Talla",
      buyerEmail: "marc@buyer.cm",
      buyerPhone: "+237690112233",
      sellerUid: SELLER_UID,
      sellerName: "Pauline Etoga",
      sellerPhone: "+237677112233",
      paymentChannel: "MTN Mobile Money (+237 676 831 188)",
      buyerPaymentRef: "MP261119.1200.B99110",
      escrowStatus: "ESCROW_PENDING_VERIFY",
      deliveryNote: "Awaiting confirmation",
      createdAt: SERVER_TS,
      updatedAt: SERVER_TS,
    })
  );

  // Android rounds commission down to whole XAF; fractional percentages remain valid.
  await assertSucceeds(
    buyerDb().collection("escrow_transactions").doc("tx_fractional_xaf").set({
      referenceCode: "GGM-884425",
      listingId: "listing_prod_fraction",
      listingTitle: "Solar Inverter 5kVA",
      listingCategory: "ELECTRONICS",
      amountXaf: 1000001,
      commissionRatePercent: 5,
      commissionXaf: 50000,
      netSellerPayoutXaf: 950001,
      buyerUid: BUYER_UID,
      buyerName: "Marc Talla",
      buyerEmail: "marc@buyer.cm",
      buyerPhone: "+237690112233",
      sellerUid: SELLER_UID,
      sellerName: "Pauline Etoga",
      sellerPhone: "+237677112233",
      paymentChannel: "MTN Mobile Money (+237 676 831 188)",
      buyerPaymentRef: "MP261119.1200.B99113",
      escrowStatus: "ESCROW_PENDING_VERIFY",
      deliveryNote: "Awaiting confirmation",
      createdAt: SERVER_TS,
      updatedAt: SERVER_TS,
    })
  );

  // Unrelated attacker cannot read buyer's escrow order
  await assertFails(spoofedCeoDb().collection("escrow_transactions").doc("tx_valid").get());
  // CEO updates must not inject unexpected escrow fields.
  await assertFails(
    ceoDb().collection("escrow_transactions").doc("tx_valid").update({
      escrowStatus: "COMPLETED_RELEASED",
      unexpectedAdminField: true,
      updatedAt: SERVER_TS,
    })
  );

  // CEO agchu30@gmail.com CAN confirm & complete escrow
  await assertSucceeds(
    ceoDb().collection("escrow_transactions").doc("tx_valid").update({
      escrowStatus: "COMPLETED_RELEASED",
      deliveryNote: "Released by CEO LAGCHU LAGCHU GIDEON",
      updatedAt: SERVER_TS,
    })
  );
});

test("Escrow creation rejects unapproved, unpaid, self-purchase, and listing-detail mismatches", async () => {
  const validListing = baseListing({
    approvalStatus: "APPROVED",
    paymentStatus: "PAYMENT_VERIFIED",
    commissionRatePercent: 5,
  });
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await db.collection("listings").doc("approved_paid").set(validListing);
    await db.collection("listings").doc("approved_unpaid").set({
      ...validListing,
      paymentStatus: "PAYMENT_SUBMITTED",
    });
    await db.collection("listings").doc("pending_paid").set({
      ...validListing,
      approvalStatus: "PENDING_APPROVAL",
    });
  });

  function escrow(overrides = {}) {
    return {
      referenceCode: "GGM-TEST-1001",
      listingId: "approved_paid",
      listingTitle: validListing.title,
      listingCategory: validListing.category,
      amountXaf: validListing.priceXaf,
      commissionRatePercent: 5,
      commissionXaf: 900000,
      netSellerPayoutXaf: 17100000,
      buyerUid: BUYER_UID,
      buyerName: "Marc Talla",
      buyerEmail: "marc@buyer.cm",
      buyerPhone: "+237690112233",
      sellerUid: SELLER_UID,
      sellerName: validListing.sellerName,
      sellerPhone: validListing.sellerPhone,
      paymentChannel: "MTN Mobile Money",
      buyerPaymentRef: "MP261119.TEST.1001",
      escrowStatus: "ESCROW_PENDING_VERIFY",
      deliveryNote: "Awaiting confirmation",
      createdAt: SERVER_TS,
      updatedAt: SERVER_TS,
      ...overrides,
    };
  }

  const db = buyerDb().collection("escrow_transactions");
  await assertSucceeds(db.doc("valid_listing").set(escrow()));
  await assertFails(db.doc("unpaid_listing").set(escrow({ listingId: "approved_unpaid" })));
  await assertFails(db.doc("pending_listing").set(escrow({ listingId: "pending_paid" })));
  await assertFails(db.doc("wrong_price").set(escrow({ amountXaf: 17000000, commissionXaf: 850000, netSellerPayoutXaf: 16150000 })));
  await assertFails(db.doc("wrong_seller").set(escrow({ sellerUid: ATTACKER_UID })));
  await assertFails(db.doc("wrong_title").set(escrow({ listingTitle: "Different listing title" })));
  await assertFails(db.doc("wrong_seller_name").set(escrow({ sellerName: "Different Seller" })));
  await assertFails(db.doc("self_purchase").set(escrow({ buyerUid: SELLER_UID })));
});



test("Bronze, Silver, and Gold membership applications can be created, read, and paid by their owner", async () => {
  const db = sellerDb();
  const plans = [
    { plan: "Bronze", amountXaf: 3000 },
    { plan: "Silver", amountXaf: 5000 },
    { plan: "Gold", amountXaf: 10000 },
  ];

  for (const [index, plan] of plans.entries()) {
    const ref = db.collection("membershipApplications").doc("member_plan_" + index);
    await assertSucceeds(ref.set({
      userId: SELLER_UID,
      fullName: "Pauline Etoga",
      email: "pauline@seller.cm",
      phone: "",
      plan: plan.plan,
      amountXaf: plan.amountXaf,
      paymentStatus: "AWAITING_PAYMENT",
      membershipStatus: "PENDING_PAYMENT",
      paymentReference: "",
      createdAt: SERVER_TS,
      updatedAt: SERVER_TS,
    }));

    await assertSucceeds(ref.get());
    await assertSucceeds(
      db.collection("membershipApplications").where("userId", "==", SELLER_UID).get()
    );

    await assertSucceeds(ref.update({
      paymentStatus: "PAYMENT_SUBMITTED",
      paymentReference: "GGM-MOMO-REF-" + index,
      phone: "+237677112233",
      updatedAt: SERVER_TS,
    }));
    await assertFails(buyerDb().collection("membershipApplications").doc("member_plan_" + index).get());
  }
});

test("Only the verified CEO can activate a submitted membership payment", async () => {
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    await ctx.firestore().collection("membershipApplications").doc("membership_to_activate").set({
      userId: SELLER_UID,
      fullName: "Pauline Etoga",
      email: "pauline@seller.cm",
      phone: "+237677112233",
      plan: "Bronze",
      amountXaf: 3000,
      paymentStatus: "PAYMENT_SUBMITTED",
      membershipStatus: "PENDING_PAYMENT",
      paymentReference: "GGM-MOMO-REF-CEO",
      createdAt: SERVER_TS,
      updatedAt: SERVER_TS,
    });
  });

  const ref = ceoDb().collection("membershipApplications").doc("membership_to_activate");
  await assertFails(ref.update({
    paymentStatus: "PAYMENT_VERIFIED",
    membershipStatus: "ACTIVE",
    verifiedBy: "attacker@example.com",
    updatedAt: SERVER_TS,
  }));
  await assertSucceeds(ref.update({
    paymentStatus: "PAYMENT_VERIFIED",
    membershipStatus: "ACTIVE",
    verifiedBy: CEO_EMAIL,
    updatedAt: SERVER_TS,
  }));
});


test("Conference registration binds each ticket to its meeting room and protects access records", async () => {
  const ref = sellerDb().collection("conferenceRegistrations").doc("conference_ticket_1");
  const registration = {
    userId: SELLER_UID,
    eventTitle: "Global Business Opportunities Forum",
    meetingRoom: "GGM-GlobalForum2027",
    fullName: "Pauline Etoga",
    email: "pauline@seller.cm",
    phone: "+237677112233",
    ticketType: "PAID",
    amountXaf: 5000,
    paymentMethod: "MTN MoMo",
    paymentReference: "MOMO-REF-2027-001",
    paymentStatus: "PAYMENT_SUBMITTED",
    ticketStatus: "PENDING",
    ticketCode: "",
    createdAt: SERVER_TS,
    updatedAt: SERVER_TS,
  };

  await assertSucceeds(ref.set(registration));
  await assertSucceeds(
    sellerDb().collection("conferenceRegistrations")
      .where("userId", "==", SELLER_UID)
      .where("meetingRoom", "==", "GGM-GlobalForum2027")
      .where("ticketStatus", "==", "PENDING").get()
  );
  await assertFails(buyerDb().collection("conferenceRegistrations").doc("conference_ticket_1").get());
  await assertFails(ref.update({ ticketStatus: "ISSUED", ticketCode: "GGM-0123456789ABCDEF" }));

  const ceoRef = ceoDb().collection("conferenceRegistrations").doc("conference_ticket_1");
  await assertSucceeds(ceoRef.update({
    paymentStatus: "PAYMENT_VERIFIED",
    ticketStatus: "ISSUED",
    ticketCode: "GGM-0123456789ABCDEF",
    verifiedBy: CEO_EMAIL,
    updatedAt: SERVER_TS,
  }));
  await assertSucceeds(
    sellerDb().collection("conferenceRegistrations")
      .where("userId", "==", SELLER_UID)
      .where("meetingRoom", "==", "GGM-GlobalForum2027")
      .where("ticketStatus", "==", "ISSUED").get()
  );
  await assertSucceeds(ceoDb().collection("conferenceRegistrations").get());

  await assertFails(sellerDb().collection("conferenceRegistrations").doc("forged_room").set({
    ...registration,
    meetingRoom: "room with spaces",
  }));
});


test("CEO can reject a conference registration before assigning a meeting room", async () => {
  const registration = {
    userId: SELLER_UID,
    eventTitle: "Global Business Opportunities Forum",
    meetingRoom: "",
    fullName: "Pauline Etoga",
    email: "pauline@seller.cm",
    phone: "+237677112233",
    ticketType: "FREE",
    amountXaf: 0,
    paymentMethod: "NONE",
    paymentReference: "",
    paymentStatus: "NOT_REQUIRED",
    ticketStatus: "PENDING",
    ticketCode: "",
    createdAt: SERVER_TS,
    updatedAt: SERVER_TS,
  };
  await assertSucceeds(
    sellerDb().collection("conferenceRegistrations").doc("conference_no_room").set(registration)
  );
  await assertSucceeds(
    ceoDb().collection("conferenceRegistrations").doc("conference_no_room").update({
      ticketStatus: "REJECTED",
      verifiedBy: CEO_EMAIL,
      updatedAt: SERVER_TS,
    })
  );
});
