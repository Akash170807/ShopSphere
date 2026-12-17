import {
  doc,
  getDoc,
  serverTimestamp,
  writeBatch,
  setDoc,
  updateDoc,
  deleteDoc,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  ADMIN_AVATAR_PATH,
  buildInitialCategories,
  buildInitialCustomers,
  buildInitialOrdersAndPayments,
  buildInitialProducts,
} from '../data/seedData';
import type {
  AdminProfile,
  Category,
  Customer,
  Order,
  OrderItem,
  OrderStatus,
  Payment,
  PaymentMethod,
  PaymentStatus,
  Product,
  StockLog,
} from '../types';
import { generateId } from '../utils/formatters';

export async function ensureAdminAndSeedWorkspace(params: {
  uid: string;
  email: string;
  fullName: string;
  photoURL?: string | null;
}): Promise<void> {
  const { uid, email, fullName, photoURL } = params;
  const adminPath = `admins/${uid}`;
  try {
    const adminRef = doc(db, 'admins', uid);
    const adminSnap = await getDoc(adminRef);
    if (!adminSnap.exists()) {
      const profilePayload: Omit<AdminProfile, 'createdAt' | 'updatedAt'> & {
        createdAt: ReturnType<typeof serverTimestamp>;
        updatedAt: ReturnType<typeof serverTimestamp>;
      } = {
        uid,
        fullName: fullName.slice(0, 100) || 'Store Admin',
        email: email.slice(0, 150),
        role: email === 'akashsahoo170807@gmail.com' ? 'super_admin' : 'admin',
        avatarUrl: (photoURL && photoURL.length <= 500 ? photoURL : ADMIN_AVATAR_PATH),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      await setDoc(adminRef, profilePayload);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, adminPath);
  }

  const storePath = `stores/${uid}`;
  try {
    const storeRef = doc(db, 'stores', uid);
    const storeSnap = await getDoc(storeRef);
    if (storeSnap.exists() && storeSnap.data()?.seeded === true) {
      return;
    }

    const batch = writeBatch(db);
    batch.set(storeRef, {
      ownerId: uid,
      storeName: 'ShopSphere India Flagship',
      currency: 'INR',
      seeded: true,
      lowStockThreshold: 10,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    const categories = buildInitialCategories(uid);
    for (const cat of categories) {
      batch.set(doc(db, 'stores', uid, 'categories', cat.id), {
        ...cat,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    const products = buildInitialProducts(uid);
    for (const prod of products) {
      batch.set(doc(db, 'stores', uid, 'products', prod.id), {
        ...prod,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    const customers = buildInitialCustomers(uid);
    for (const cust of customers) {
      batch.set(doc(db, 'stores', uid, 'customers', cust.id), {
        ...cust,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    const { orders, payments, stockLogs } = buildInitialOrdersAndPayments(uid);
    for (const ord of orders) {
      batch.set(doc(db, 'stores', uid, 'orders', ord.id), {
        ...ord,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    for (const pay of payments) {
      batch.set(doc(db, 'stores', uid, 'payments', pay.id), {
        ...pay,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    for (const log of stockLogs) {
      batch.set(doc(db, 'stores', uid, 'stockLogs', log.id), {
        ...log,
        createdAt: serverTimestamp(),
      });
    }

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, storePath);
  }
}

export async function saveCategory(
  storeId: string,
  data: Omit<Category, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>,
  existingId?: string
): Promise<string> {
  const id = existingId || generateId('cat');
  const path = `stores/${storeId}/categories/${id}`;
  try {
    const ref = doc(db, 'stores', storeId, 'categories', id);
    if (existingId) {
      await updateDoc(ref, {
        name: data.name.trim(),
        slug: data.slug.trim(),
        description: data.description.trim(),
        colorToken: data.colorToken,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        id,
        ownerId: storeId,
        name: data.name.trim(),
        slug: data.slug.trim(),
        description: data.description.trim(),
        colorToken: data.colorToken,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    return id;
  } catch (error) {
    handleFirestoreError(error, existingId ? OperationType.UPDATE : OperationType.CREATE, path);
  }
}

export async function removeCategory(storeId: string, categoryId: string): Promise<void> {
  const path = `stores/${storeId}/categories/${categoryId}`;
  try {
    await deleteDoc(doc(db, 'stores', storeId, 'categories', categoryId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function saveProduct(
  storeId: string,
  data: Omit<Product, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>,
  existingProduct?: Product
): Promise<string> {
  const id = existingProduct?.id || generateId('prod');
  const path = `stores/${storeId}/products/${id}`;
  try {
    const batch = writeBatch(db);
    const ref = doc(db, 'stores', storeId, 'products', id);

    if (existingProduct) {
      batch.update(ref, {
        sku: data.sku.trim(),
        name: data.name.trim(),
        categoryId: data.categoryId,
        categoryName: data.categoryName,
        brand: data.brand.trim(),
        description: data.description.trim(),
        price: Number(data.price),
        discountPrice: Number(data.discountPrice),
        stock: Number(data.stock),
        lowStockThreshold: Number(data.lowStockThreshold),
        status: data.status,
        imageUrl: data.imageUrl,
        soldCount: Number(data.soldCount),
        updatedAt: serverTimestamp(),
      });

      const delta = Number(data.stock) - existingProduct.stock;
      if (delta !== 0) {
        const logId = generateId('log');
        batch.set(doc(db, 'stores', storeId, 'stockLogs', logId), {
          id: logId,
          ownerId: storeId,
          productId: id,
          productName: data.name.trim(),
          sku: data.sku.trim(),
          changeAmount: delta,
          previousStock: existingProduct.stock,
          newStock: Number(data.stock),
          reason: delta > 0 ? 'Manual Stock Increase (Product Edit)' : 'Manual Stock Adjustment (Product Edit)',
          orderId: '',
          loggedAt: new Date().toISOString(),
          createdAt: serverTimestamp(),
        });
      }
    } else {
      batch.set(ref, {
        id,
        ownerId: storeId,
        sku: data.sku.trim(),
        name: data.name.trim(),
        categoryId: data.categoryId,
        categoryName: data.categoryName,
        brand: data.brand.trim(),
        description: data.description.trim(),
        price: Number(data.price),
        discountPrice: Number(data.discountPrice),
        stock: Number(data.stock),
        lowStockThreshold: Number(data.lowStockThreshold),
        status: data.status,
        imageUrl: data.imageUrl,
        soldCount: Number(data.soldCount || 0),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      if (data.stock > 0) {
        const logId = generateId('log');
        batch.set(doc(db, 'stores', storeId, 'stockLogs', logId), {
          id: logId,
          ownerId: storeId,
          productId: id,
          productName: data.name.trim(),
          sku: data.sku.trim(),
          changeAmount: Number(data.stock),
          previousStock: 0,
          newStock: Number(data.stock),
          reason: 'Initial Product Stock',
          orderId: '',
          loggedAt: new Date().toISOString(),
          createdAt: serverTimestamp(),
        });
      }
    }

    await batch.commit();
    return id;
  } catch (error) {
    handleFirestoreError(error, existingProduct ? OperationType.UPDATE : OperationType.CREATE, path);
  }
}

export async function adjustProductStock(
  storeId: string,
  product: Product,
  newStock: number,
  reason: string
): Promise<void> {
  const path = `stores/${storeId}/products/${product.id}`;
  const cleanNewStock = Math.max(0, Math.floor(newStock));
  const delta = cleanNewStock - product.stock;
  if (delta === 0) return;

  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'stores', storeId, 'products', product.id), {
      stock: cleanNewStock,
      updatedAt: serverTimestamp(),
    });
    const logId = generateId('log');
    batch.set(doc(db, 'stores', storeId, 'stockLogs', logId), {
      id: logId,
      ownerId: storeId,
      productId: product.id,
      productName: product.name,
      sku: product.sku,
      changeAmount: delta,
      previousStock: product.stock,
      newStock: cleanNewStock,
      reason: reason.trim().slice(0, 160) || 'Manual Stock Update',
      orderId: '',
      loggedAt: new Date().toISOString(),
      createdAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function removeProduct(storeId: string, productId: string): Promise<void> {
  const path = `stores/${storeId}/products/${productId}`;
  try {
    await deleteDoc(doc(db, 'stores', storeId, 'products', productId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function saveCustomer(
  storeId: string,
  data: Omit<Customer, 'id' | 'ownerId' | 'customerCode' | 'createdAt' | 'updatedAt'>,
  existingCustomer?: Customer,
  nextCode?: string
): Promise<string> {
  const id = existingCustomer?.id || generateId('cust');
  const path = `stores/${storeId}/customers/${id}`;
  try {
    const ref = doc(db, 'stores', storeId, 'customers', id);
    if (existingCustomer) {
      await updateDoc(ref, {
        fullName: data.fullName.trim(),
        email: data.email.trim(),
        phone: data.phone.trim(),
        city: data.city.trim(),
        state: data.state.trim(),
        address: data.address.trim(),
        registrationDate: data.registrationDate,
        isFictionalSample: data.isFictionalSample,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        id,
        ownerId: storeId,
        customerCode: nextCode || `CUST-${Math.floor(1000 + Math.random() * 9000)}`,
        fullName: data.fullName.trim(),
        email: data.email.trim(),
        phone: data.phone.trim(),
        city: data.city.trim(),
        state: data.state.trim(),
        address: data.address.trim(),
        registrationDate: data.registrationDate,
        isFictionalSample: data.isFictionalSample,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    return id;
  } catch (error) {
    handleFirestoreError(error, existingCustomer ? OperationType.UPDATE : OperationType.CREATE, path);
  }
}

export async function removeCustomer(storeId: string, customerId: string): Promise<void> {
  const path = `stores/${storeId}/customers/${customerId}`;
  try {
    await deleteDoc(doc(db, 'stores', storeId, 'customers', customerId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function createOrderWithInventoryAndPayment(params: {
  storeId: string;
  orderNumber: string;
  customer: Customer;
  items: OrderItem[];
  discountAmount: number;
  status: OrderStatus;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  orderDate: string;
  notes: string;
  productsMap: Map<string, Product>;
}): Promise<string> {
  const {
    storeId,
    orderNumber,
    customer,
    items,
    discountAmount,
    status,
    paymentMethod,
    paymentStatus,
    orderDate,
    notes,
    productsMap,
  } = params;

  const shouldDeduct = status !== 'Pending' && status !== 'Cancelled';
  const subtotal = items.reduce((sum, item) => sum + item.lineTotal, 0);
  const safeDiscount = Math.min(Math.max(0, discountAmount), subtotal);
  const finalAmount = Math.max(0, subtotal - safeDiscount);

  // Verify stock availability against current inventory
  for (const item of items) {
    const prod = productsMap.get(item.productId);
    if (!prod) {
      throw new Error(`Product "${item.productName}" is no longer available.`);
    }
    if (status !== 'Cancelled' && item.quantity > prod.stock) {
      throw new Error(
        `Insufficient inventory for ${prod.name}: requested ${item.quantity}, available ${prod.stock}.`
      );
    }
  }

  const orderId = generateId('ord');
  const paymentId = generateId('pay');
  const nowIso = new Date().toISOString();
  const path = `stores/${storeId}/orders/${orderId}`;

  const timeline = [
    {
      status: 'Pending',
      timestamp: nowIso,
      note: 'Order created in ShopSphere admin',
    },
  ];
  if (status !== 'Pending') {
    timeline.push({
      status,
      timestamp: nowIso,
      note:
        status === 'Cancelled'
          ? 'Order marked cancelled'
          : `Order ${status.toLowerCase()} and inventory reserved`,
    });
  }

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'stores', storeId, 'orders', orderId), {
      id: orderId,
      ownerId: storeId,
      orderNumber,
      customerId: customer.id,
      customerName: customer.fullName,
      customerCity: customer.city,
      items,
      subtotal,
      discountAmount: safeDiscount,
      finalAmount,
      status,
      paymentMethod,
      paymentStatus,
      stockDeducted: shouldDeduct,
      orderDate,
      notes: notes.trim(),
      timeline,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    const paySuffix = orderNumber.split('-').pop() || Math.floor(1000 + Math.random() * 9000);
    batch.set(doc(db, 'stores', storeId, 'payments', paymentId), {
      id: paymentId,
      ownerId: storeId,
      paymentCode: `PAY-2026-${paySuffix}`,
      orderId,
      orderNumber,
      customerId: customer.id,
      customerName: customer.fullName,
      method: paymentMethod,
      amount: finalAmount,
      paymentDate: orderDate,
      status: paymentStatus,
      referenceNote: `Simulated ${paymentMethod} ref #SIM-${paySuffix}`,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    if (shouldDeduct) {
      for (const item of items) {
        const prod = productsMap.get(item.productId)!;
        const newStock = Math.max(0, prod.stock - item.quantity);
        batch.update(doc(db, 'stores', storeId, 'products', prod.id), {
          stock: newStock,
          soldCount: prod.soldCount + item.quantity,
          updatedAt: serverTimestamp(),
        });

        const logId = generateId('log');
        batch.set(doc(db, 'stores', storeId, 'stockLogs', logId), {
          id: logId,
          ownerId: storeId,
          productId: prod.id,
          productName: prod.name,
          sku: prod.sku,
          changeAmount: -item.quantity,
          previousStock: prod.stock,
          newStock,
          reason: `Order Confirmed (${orderNumber})`,
          orderId,
          loggedAt: nowIso,
          createdAt: serverTimestamp(),
        });
      }
    }

    await batch.commit();
    return orderId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateOrderDetailsAndStatus(params: {
  storeId: string;
  existingOrder: Order;
  newStatus: OrderStatus;
  newPaymentMethod: PaymentMethod;
  newPaymentStatus: PaymentStatus;
  newDiscountAmount: number;
  newItems: OrderItem[];
  newNotes: string;
  linkedPayment?: Payment;
  productsMap: Map<string, Product>;
}): Promise<void> {
  const {
    storeId,
    existingOrder,
    newStatus,
    newPaymentMethod,
    newPaymentStatus,
    newDiscountAmount,
    newItems,
    newNotes,
    linkedPayment,
    productsMap,
  } = params;

  const nowIso = new Date().toISOString();
  const path = `stores/${storeId}/orders/${existingOrder.id}`;
  const subtotal = newItems.reduce((sum, item) => sum + item.lineTotal, 0);
  const safeDiscount = Math.min(Math.max(0, newDiscountAmount), subtotal);
  const finalAmount = Math.max(0, subtotal - safeDiscount);

  const shouldHaveStockDeducted = newStatus !== 'Pending' && newStatus !== 'Cancelled';
  const wasStockDeducted = existingOrder.stockDeducted;

  // Build stock delta per product
  const stockDeltas = new Map<string, number>();
  if (wasStockDeducted) {
    for (const oldItem of existingOrder.items) {
      stockDeltas.set(oldItem.productId, (stockDeltas.get(oldItem.productId) || 0) + oldItem.quantity);
    }
  }
  if (shouldHaveStockDeducted) {
    for (const nextItem of newItems) {
      stockDeltas.set(nextItem.productId, (stockDeltas.get(nextItem.productId) || 0) - nextItem.quantity);
    }
  }

  // Validate no product drops below 0 stock
  for (const [productId, delta] of stockDeltas.entries()) {
    if (delta < 0) {
      const prod = productsMap.get(productId);
      if (!prod) {
        throw new Error('Referenced product is no longer in the catalog.');
      }
      if (prod.stock + delta < 0) {
        throw new Error(
          `Insufficient stock for ${prod.name}: need ${Math.abs(delta)} additional units, only ${prod.stock} in stock.`
        );
      }
    }
  }

  const nextTimeline = [...existingOrder.timeline];
  if (newStatus !== existingOrder.status) {
    nextTimeline.push({
      status: newStatus,
      timestamp: nowIso,
      note:
        newStatus === 'Cancelled'
          ? 'Order cancelled and reserved stock restored'
          : `Status updated to ${newStatus}`,
    });
  }

  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'stores', storeId, 'orders', existingOrder.id), {
      items: newItems,
      subtotal,
      discountAmount: safeDiscount,
      finalAmount,
      status: newStatus,
      paymentMethod: newPaymentMethod,
      paymentStatus: newPaymentStatus,
      stockDeducted: shouldHaveStockDeducted,
      notes: newNotes.trim(),
      timeline: nextTimeline.slice(-12),
      updatedAt: serverTimestamp(),
    });

    if (linkedPayment) {
      batch.update(doc(db, 'stores', storeId, 'payments', linkedPayment.id), {
        method: newPaymentMethod,
        amount: finalAmount,
        status: newPaymentStatus,
        referenceNote: `Simulated ${newPaymentMethod} ref (${newStatus})`,
        updatedAt: serverTimestamp(),
      });
    }

    for (const [productId, delta] of stockDeltas.entries()) {
      if (delta === 0) continue;
      const prod = productsMap.get(productId);
      if (!prod) continue;
      const newStock = Math.max(0, prod.stock + delta);
      const newSoldCount = Math.max(0, prod.soldCount - delta);
      batch.update(doc(db, 'stores', storeId, 'products', productId), {
        stock: newStock,
        soldCount: newSoldCount,
        updatedAt: serverTimestamp(),
      });

      const logId = generateId('log');
      batch.set(doc(db, 'stores', storeId, 'stockLogs', logId), {
        id: logId,
        ownerId: storeId,
        productId,
        productName: prod.name,
        sku: prod.sku,
        changeAmount: delta,
        previousStock: prod.stock,
        newStock,
        reason:
          delta < 0
            ? `Order Confirmed (${existingOrder.orderNumber})`
            : `Stock Restored (${existingOrder.orderNumber})`,
        orderId: existingOrder.id,
        loggedAt: nowIso,
        createdAt: serverTimestamp(),
      });
    }

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function removeOrder(
  storeId: string,
  orderId: string,
  linkedPaymentId?: string
): Promise<void> {
  const path = `stores/${storeId}/orders/${orderId}`;
  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'stores', storeId, 'orders', orderId));
    if (linkedPaymentId) {
      batch.delete(doc(db, 'stores', storeId, 'payments', linkedPaymentId));
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function updatePaymentRecord(
  storeId: string,
  payment: Payment,
  updates: { method: PaymentMethod; status: PaymentStatus; referenceNote: string }
): Promise<void> {
  const path = `stores/${storeId}/payments/${payment.id}`;
  try {
    await updateDoc(doc(db, 'stores', storeId, 'payments', payment.id), {
      method: updates.method,
      status: updates.status,
      referenceNote: updates.referenceNote.trim().slice(0, 120),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}
