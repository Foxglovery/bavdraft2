import { initializeApp } from "firebase/app";
import {
  getFirestore,
  collection,
  doc,
  addDoc,
  setDoc,
  updateDoc,
  deleteDoc,
  getDocs,
  getDoc,
  query,
  where,
  orderBy,
  serverTimestamp,
  runTransaction,
} from "firebase/firestore";
import {
  getAuth,
  signInWithEmailAndPassword,
  signOut,
  onAuthStateChanged,
} from "firebase/auth";

// Firebase configuration - using environment variables
const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
};

// Initialize Firebase
const app = initializeApp(firebaseConfig);
const db = getFirestore(app);
const auth = getAuth(app);

// Test Firebase connection
console.log("Firebase initialized with config:", {
  projectId: firebaseConfig.projectId,
  authDomain: firebaseConfig.authDomain,
});

// ----------------------
// Schema helpers
// ----------------------

const assertHasFields = (obj, requiredKeys, context) => {
  const missing = requiredKeys.filter(
    (k) => obj[k] === undefined || obj[k] === null
  );
  if (missing.length > 0) {
    throw new Error(
      `${context} missing required field(s): ${missing.join(", ")}`
    );
  }
};

// Products
const normalizeProduct = (data) => {
  assertHasFields(
    data,
    ["acronym", "active", "inventoryCount", "name"],
    "Product"
  );
  return {
    acronym: String(data.acronym).trim(),
    active: Boolean(data.active),
    inventoryCount: Number(data.inventoryCount),
    name: String(data.name).trim(),
    unit: data.unit ? String(data.unit).trim() : "pcs", // ✅ default
    unitQty: Number(data.unitQty ?? 1),
  };
};

// Oil Batches
const normalizeOilBatch = (data) => {
  assertHasFields(
    data,
    [
      "amountGrams",
      "dateRecieved",
      "oilBatchCode",
      "potencyPercent",
      "remainingGrams",
      "type",
    ],
    "OilBatch"
  );
  return {
    amountGrams: Number(data.amountGrams),
    dateRecieved: data.dateRecieved,
    oilBatchCode: String(data.oilBatchCode).trim(),
    potencyPercent: Number(data.potencyPercent),
    remainingGrams: Number(data.remainingGrams),
    type: String(data.type).trim(),
  };
};

// Product Batches
const withCollectionPath = (value, collectionPath) => {
  if (typeof value !== "string" || value.length === 0) return value;
  return value.startsWith(`/${collectionPath}/`)
    ? value
    : `/${collectionPath}/${value}`;
};

const normalizeProductBatch = (data) => {
  assertHasFields(
    data,
    [
      "batchCode",
      "dateMade",
      "dateStr",
      "dosageMg",
      "oilBatchCode",
      "oilBatchId",
      "oilType",
      "productAcronym",
      "productId",
      "quantityProduced",
    ],
    "ProductBatch"
  );
  return {
    batchCode: String(data.batchCode).trim(),
    dateMade: data.dateMade,
    dateStr: String(data.dateStr).trim(),
    dosageMg: Number(data.dosageMg),
    oilBatchCode: String(data.oilBatchCode).trim(),
    oilBatchId: withCollectionPath(
      String(data.oilBatchId).trim(),
      "oilBatches"
    ),
    oilType: String(data.oilType).trim(),
    productAcronym: String(data.productAcronym).trim(),
    productId: withCollectionPath(String(data.productId).trim(), "products"),
    quantityProduced: Number(data.quantityProduced),
    remainingQuantity: Number(
      data.remainingQuantity !== undefined
        ? data.remainingQuantity
        : data.quantityProduced
    ),
  };
};

// Authentication functions
export const signIn = (email, password) => {
  return signInWithEmailAndPassword(auth, email, password);
};

export const signOutUser = () => {
  return signOut(auth);
};

export const onAuthChange = (callback) => {
  return onAuthStateChanged(auth, callback);
};

// Products collection
export const addProduct = async (productData) => {
  return addDoc(collection(db, "products"), {
    ...normalizeProduct(productData),
    createdAt: serverTimestamp(),
  });
};

export const getProducts = async () => {
  try {
    console.log("Fetching products from Firestore...");
    const querySnapshot = await getDocs(collection(db, "products"));
    const products = querySnapshot.docs.map((doc) => ({
      id: doc.id,
      ...doc.data(),
    }));
    console.log("Products fetched:", products.length);
    return products;
  } catch (error) {
    console.error("Error fetching products:", error);
    throw error;
  }
};

export const updateProduct = async (productId, productData) => {
  const productRef = doc(db, "products", productId);
  return updateDoc(productRef, normalizeProduct({ ...productData }));
};

export const deleteProduct = async (productId) => {
  const productRef = doc(db, "products", productId);
  return deleteDoc(productRef);
};

// Oil batches collection
export const addOilBatch = async (oilBatchData) => {
  return addDoc(collection(db, "oilBatches"), {
    ...normalizeOilBatch(oilBatchData),
    createdAt: serverTimestamp(),
  });
};

export const getOilBatches = async () => {
  const querySnapshot = await getDocs(collection(db, "oilBatches"));
  return querySnapshot.docs.map((doc) => ({ id: doc.id, ...doc.data() }));
};

export const deleteOilBatch = async (oilBatchId) => {
  const oilBatchRef = doc(db, "oilBatches", oilBatchId);
  return deleteDoc(oilBatchRef);
};

export const updateOilBatch = async (oilBatchId, oilBatchData) => {
  const oilBatchRef = doc(db, "oilBatches", oilBatchId);
  return updateDoc(oilBatchRef, normalizeOilBatch({ ...oilBatchData }));
};

// Product batches collection
export const addBatch = async (batchData) => {
  return addDoc(collection(db, "productBatches"), {
    ...normalizeProductBatch(batchData),
    createdAt: serverTimestamp(),
  });
};

export const getBatches = async () => {
  const querySnapshot = await getDocs(collection(db, "productBatches"));
  return querySnapshot.docs.map((doc) => ({ id: doc.id, ...doc.data() }));
};

export const getBatchesByProduct = async (productId) => {
  const q = query(
    collection(db, "productBatches"),
    where("productId", "==", productId)
  );
  const querySnapshot = await getDocs(q);
  return querySnapshot.docs.map((doc) => ({ id: doc.id, ...doc.data() }));
};

export const getRecentBatchesByProduct = async (productId, limit = 4) => {
  console.log("Querying productBatches for productId:", productId);
  try {
    const q = query(
      collection(db, "productBatches"),
      where("productId", "==", productId),
      orderBy("dateMade", "desc")
    );
    const querySnapshot = await getDocs(q);
    const results = querySnapshot.docs
      .slice(0, limit)
      .map((doc) => ({ id: doc.id, ...doc.data() }));
    console.log("Found batches:", results);
    return results;
  } catch (error) {
    console.log("OrderBy failed, trying without orderBy:", error);
    // Fallback without orderBy in case of indexing issues
    const q = query(
      collection(db, "productBatches"),
      where("productId", "==", productId)
    );
    const querySnapshot = await getDocs(q);
    const results = querySnapshot.docs
      .map((doc) => ({ id: doc.id, ...doc.data() }))
      .sort((a, b) => {
        const dateA = a.dateMade?.toDate
          ? a.dateMade.toDate()
          : new Date(a.dateMade);
        const dateB = b.dateMade?.toDate
          ? b.dateMade.toDate()
          : new Date(b.dateMade);
        return dateB - dateA;
      })
      .slice(0, limit);
    console.log("Found batches (fallback):", results);
    return results;
  }
};

export const updateBatch = async (batchId, batchData) => {
  const batchRef = doc(db, "productBatches", batchId);
  return updateDoc(batchRef, normalizeProductBatch({ ...batchData }));
};

// Decrement remainingQuantity on a product batch, clamped to >= 0
export const decrementBatchRemaining = async (batchId, amount) => {
  if (!batchId || !Number.isFinite(amount) || amount <= 0) return;
  const ref = doc(db, "productBatches", batchId);
  await runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists()) throw new Error("Batch not found");
    const data = snap.data();
    // If remainingQuantity was never set (old docs), start from quantityProduced.
    const curr = Number(data.remainingQuantity ?? data.quantityProduced ?? 0);
    const next = Math.max(0, curr - Number(amount));
    tx.update(ref, { remainingQuantity: next, lastUpdated: serverTimestamp() });
  });
};

// Inventory collection
export const getInventory = async () => {
  const querySnapshot = await getDocs(collection(db, "inventory"));
  return querySnapshot.docs.map((doc) => ({ id: doc.id, ...doc.data() }));
};

export const updateInventory = async (productId, inventoryData) => {
  const inventoryRef = doc(db, "inventory", productId);
  return updateDoc(inventoryRef, {
    ...inventoryData,
    lastUpdated: serverTimestamp(),
  });
};

export const addInventory = async (inventoryData) => {
  return addDoc(collection(db, "inventory"), {
    ...inventoryData,
    lastUpdated: serverTimestamp(),
  });
};

// Fulfillment logs collection
export const addFulfillmentLog = async (fulfillmentData) => {
  return addDoc(collection(db, "fulfillmentLogs"), {
    ...fulfillmentData,
    createdAt: serverTimestamp(),
  });
};

export const getFulfillmentLogs = async () => {
  const querySnapshot = await getDocs(collection(db, "fulfillmentLogs"));
  return querySnapshot.docs.map((doc) => ({ id: doc.id, ...doc.data() }));
};

export const getFulfillmentLogsByDate = async (date) => {
  const q = query(collection(db, "fulfillmentLogs"), where("date", "==", date));
  const querySnapshot = await getDocs(q);
  return querySnapshot.docs.map((doc) => ({ id: doc.id, ...doc.data() }));
};

// --- Production logs collection ---
export const addProductionLog = async (logData) => {
  return addDoc(collection(db, "productionLogs"), {
    ...logData,
    createdAt: serverTimestamp(),
  });
};

export const getProductionLogsByDate = async (date) => {
  // date: 'YYYY-MM-DD'
  const q = query(collection(db, "productionLogs"), where("date", "==", date));
  const snap = await getDocs(q);
  // sort client-side by createdAt desc (no composite index needed)
  return snap.docs
    .map((d) => ({ id: d.id, ...d.data() }))
    .sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));
};

export const getRecentProductionLogs = async (limitCount = 25) => {
  // Simple recent read; you can add orderBy('createdAt','desc') later if you build an index
  const snap = await getDocs(collection(db, "productionLogs"));
  return snap.docs
    .map((d) => ({ id: d.id, ...d.data() }))
    .sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0))
    .slice(0, limitCount);
};

export const getProductionLogsFiltered = async ({
  startDate, // 'YYYY-MM-DD' (inclusive)
  endDate, // 'YYYY-MM-DD' (inclusive)
  productAcronym, // exact match optional
  userEmail, // exact match optional
  batchPrefix, // prefix on batchCode optional
  limitCount = 100,
} = {}) => {
  const base = collection(db, "productionLogs");
  const constraints = [];

  // Date range (safe + cheap)
  if (startDate) constraints.push(where("date", ">=", startDate));
  if (endDate) constraints.push(where("date", "<=", endDate));

  // Exact facets (cheap)
  if (productAcronym)
    constraints.push(where("productAcronym", "==", productAcronym));
  if (userEmail) constraints.push(where("userEmail", "==", userEmail));

  // Run the query (no orderBy to avoid composite index requirements)
  const q = query(base, ...constraints);
  const snap = await getDocs(q);

  // Client-side filter for prefix + client-side sort
  let rows = snap.docs.map((d) => ({ id: d.id, ...d.data() }));

  if (batchPrefix) {
    const p = batchPrefix.toLowerCase();
    rows = rows.filter((r) => (r.batchCode || "").toLowerCase().startsWith(p));
  }

  rows.sort(
    (a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0)
  );
  return rows.slice(0, limitCount);
};

// Retail requests collection
export const addRetailRequest = async (requestData) => {
  return addDoc(collection(db, "retailRequests"), {
    ...requestData,
    createdAt: serverTimestamp(),
  });
};

export const getRetailRequests = async () => {
  const querySnapshot = await getDocs(collection(db, "retailRequests"));
  return querySnapshot.docs.map((doc) => ({ id: doc.id, ...doc.data() }));
};

export const getPendingRetailRequests = async () => {
  const q = query(
    collection(db, "retailRequests"),
    where("status", "==", "pending")
  );
  const querySnapshot = await getDocs(q);
  return querySnapshot.docs.map((doc) => ({ id: doc.id, ...doc.data() }));
};

export const updateRetailRequest = async (requestId, requestData) => {
  const requestRef = doc(db, "retailRequests", requestId);
  return updateDoc(requestRef, requestData);
};

// Users collection
export const addUser = async (userData, uid) => {
  if (!uid) {
    throw new Error("UID is required to create a user document");
  }
  const userRef = doc(db, "users", uid);
  return setDoc(userRef, {
    ...userData,
    uid: uid,
    createdAt: serverTimestamp(),
  });
};

export const getUsers = async () => {
  try {
    console.log("Fetching users from Firestore...");
    const querySnapshot = await getDocs(collection(db, "users"));
    const users = querySnapshot.docs.map((doc) => ({
      id: doc.id,
      ...doc.data(),
    }));
    console.log("Users fetched:", users.length);
    return users;
  } catch (error) {
    console.error("Error fetching users:", error);
    throw error;
  }
};

export const getUserByUid = async (uid) => {
  if (!uid) {
    throw new Error("UID is required to get a user document");
  }
  const userRef = doc(db, "users", uid);
  const userDoc = await getDoc(userRef);
  if (userDoc.exists()) {
    return { id: userDoc.id, ...userDoc.data() };
  }
  return null;
};

export const updateUser = async (uid, userData) => {
  if (!uid) {
    throw new Error("UID is required to update a user document");
  }
  const userRef = doc(db, "users", uid);
  return updateDoc(userRef, {
    ...userData,
    lastUpdated: serverTimestamp(),
  });
};

export const deleteUser = async (uid) => {
  if (!uid) {
    throw new Error("UID is required to delete a user document");
  }
  const userRef = doc(db, "users", uid);
  return deleteDoc(userRef);
};

// Utility function to create or update user document on signup
export const createOrUpdateUserDocument = async (uid, userData) => {
  if (!uid) {
    throw new Error("UID is required to create or update a user document");
  }
  const userRef = doc(db, "users", uid);
  return setDoc(
    userRef,
    {
      ...userData,
      uid: uid,
      lastUpdated: serverTimestamp(),
    },
    { merge: true }
  ); // merge: true will update existing document or create new one
};

// --- Label print queue ---
export const addLabelToQueue = async (item) => {
  // item: { userId, userEmail, batchId, batchCode, productAcronym, dosageMg, oilType, dateStr, qty }
  return addDoc(collection(db, "labelQueue"), {
    ...item,
    printed: false,
    createdAt: serverTimestamp(),
  });
};

export const getMyLabelQueue = async (userId) => {
  const q = query(
    collection(db, "labelQueue"),
    where("userId", "==", userId),
    where("printed", "==", false)
  );
  const snap = await getDocs(q);
  const rows = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
  // client-side sort newest first (avoid index requirement)
  rows.sort(
    (a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0)
  );
  return rows;
};

export const markQueuePrinted = async (userId) => {
  const q = query(
    collection(db, "labelQueue"),
    where("userId", "==", userId),
    where("printed", "==", false)
  );
  const snap = await getDocs(q);
  const batchUpdates = snap.docs.map((d) =>
    updateDoc(d.ref, { printed: true, printedAt: serverTimestamp() })
  );
  await Promise.all(batchUpdates);
};

export const deleteFromQueue = async (docId) => {
  return deleteDoc(doc(db, "labelQueue", docId));
};

// Utility function for batch code generation
export const generateBatchCode = (
  productCode,
  oilBatchNumber,
  date = new Date()
) => {
  const mm = String(date.getMonth() + 1).padStart(2, "0");
  const dd = String(date.getDate()).padStart(2, "0");
  const yy = String(date.getFullYear()).slice(-2);
  return `${productCode}-DC${oilBatchNumber}-${mm}-${dd}-${yy}`;
};

// One queue doc per (userId + productAcronym + batchCode) while printed === false
// Fields: qtyTotal, qtyRemaining
export const upsertQueueItem = async ({
  userId,
  userEmail = "",
  productAcronym,
  batchCode,
  batchId = "",
  dosageMg = 0,
  oilType = "",
  dateStr = "",
  qty,
}) => {
  if (!userId || !productAcronym || !batchCode || !qty)
    throw new Error("upsertQueueItem: missing fields");

  // find existing unprinted doc for this combo
  const q = query(
    collection(db, "labelQueue"),
    where("userId", "==", userId),
    where("printed", "==", false),
    where("productAcronym", "==", productAcronym),
    where("batchCode", "==", batchCode)
  );
  const snap = await getDocs(q);

  if (snap.empty) {
    // create new doc
    return addDoc(collection(db, "labelQueue"), {
      userId,
      userEmail,
      productAcronym,
      batchCode,
      batchId,
      dosageMg,
      oilType,
      dateStr,
      qtyTotal: Number(qty),
      qtyRemaining: Number(qty),
      printed: false,
      createdAt: serverTimestamp(),
    });
  } else {
    // increment totals on the first match (there should only be one)
    const ref = snap.docs[0].ref;
    return runTransaction(db, async (tx) => {
      const cur = await tx.get(ref);
      const data = cur.data() || {};
      const nextTotal = Number(data.qtyTotal || 0) + Number(qty);
      const nextRemain = Number(data.qtyRemaining || 0) + Number(qty);
      tx.update(ref, {
        qtyTotal: nextTotal,
        qtyRemaining: nextRemain,
        lastUpdated: serverTimestamp(),
      });
      return ref;
    });
  }
};

// Scan-time consume: decrement queue.qtyRemaining and inventory (and batch remaining) atomically
export const consumeFromQueue = async ({ queueId, amount = 1 }) => {
  if (!queueId || !Number.isFinite(amount) || amount <= 0)
    throw new Error("consumeFromQueue: bad args");
  const qRef = doc(db, "labelQueue", queueId);

  await runTransaction(db, async (tx) => {
    const qSnap = await tx.get(qRef);
    if (!qSnap.exists()) throw new Error("Queue doc not found");
    const qData = qSnap.data();

    const remain = Number(qData.qtyRemaining || 0);
    if (remain <= 0) throw new Error("Nothing remaining to consume");
    const dec = Math.min(remain, Number(amount));
    const newRemain = remain - dec;

    // 1) update queue
    tx.update(qRef, {
      qtyRemaining: newRemain,
      lastUpdated: serverTimestamp(),
    });

    // 2) decrement product inventory (your inventory docs use productId = acronym)
    //    find inventory doc by productId == productAcronym
    const invQ = query(
      collection(db, "inventory"),
      where("productId", "==", qData.productAcronym)
    );
    const invSnap = await getDocs(invQ);
    if (!invSnap.empty) {
      const invRef = invSnap.docs[0].ref;
      const inv = invSnap.docs[0].data() || {};
      const nextAvail = Math.max(0, Number(inv.totalAvailable || 0) - dec);
      tx.update(invRef, {
        totalAvailable: nextAvail,
        lastUpdated: serverTimestamp(),
      });
    }

    // 3) decrement batch remaining (if we have a product batch id)
    if (qData.batchId) {
      const cleanId = String(qData.batchId).replace("/productBatches/", "");
      const bRef = doc(db, "productBatches", cleanId);
      const bSnap = await tx.get(bRef);
      if (bSnap.exists()) {
        const b = bSnap.data();
        const curr = Number(b.remainingQuantity ?? b.quantityProduced ?? 0);
        const next = Math.max(0, curr - dec);
        tx.update(bRef, {
          remainingQuantity: next,
          lastUpdated: serverTimestamp(),
        });
      }
    }
  });
};

console.log("Firebase config:", firebaseConfig);

export { db, auth };
