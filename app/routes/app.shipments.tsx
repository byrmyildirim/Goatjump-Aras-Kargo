import type { LoaderFunctionArgs, ActionFunctionArgs } from "@remix-run/node";
import { json } from "@remix-run/node";
import { useLoaderData, useFetcher, useSubmit, useNavigate, useNavigation, Link as RemixLink } from "@remix-run/react";
import {
    Page,
    Layout,
    Card,
    ResourceList,
    ResourceItem,
    Text,
    Badge,
    Button,
    Modal,
    BlockStack,
    InlineStack,
    TextField,
    Select,
    Checkbox,
    Banner,
    Tabs,
    Tooltip,
    Icon,
    Box,
} from "@shopify/polaris";
import { 
    SearchIcon, 
    RefreshIcon, 
    EditIcon, 
    DeleteIcon, 
    PrintIcon,
    CheckIcon
} from "@shopify/polaris-icons";
import { TitleBar } from "@shopify/app-bridge-react";
import { authenticate } from "../shopify.server";
import prisma from "../db.server";
import { sendPackageToAras, getShipmentStatus, getBarcode, getDeliveryStatusSmart } from "../services/arasKargo.server";
import { useState, useEffect } from "react";

// Cargo companies list with tracking URL patterns
const CARGO_COMPANIES = [
    { value: 'Aras Kargo', label: 'Aras Kargo', urlPattern: 'http://kargotakip.araskargo.com.tr/mainpage.aspx?code={tracking}' },
    { value: 'MNG Kargo', label: 'MNG Kargo', urlPattern: 'https://www.mngkargo.com.tr/wps/portal/kargotakip?code={tracking}' },
    { value: 'Yurtiçi Kargo', label: 'Yurtiçi Kargo', urlPattern: 'https://www.yurticikargo.com/tr/online-servisler/gonderi-sorgula?code={tracking}' },
    { value: 'Sürat Kargo', label: 'Sürat Kargo', urlPattern: 'https://www.suratkargo.com.tr/KargoTakip?kargotakipno={tracking}' },
    { value: 'PTT Kargo', label: 'PTT Kargo', urlPattern: 'https://gonderitakip.ptt.gov.tr/Track/Verify?q={tracking}' },
    { value: 'UPS Kargo', label: 'UPS Kargo', urlPattern: 'https://www.ups.com/track?tracknum={tracking}' },
    { value: 'DHL', label: 'DHL', urlPattern: 'https://www.dhl.com/tr-tr/home/tracking.html?tracking-id={tracking}' },
    { value: 'FedEx', label: 'FedEx', urlPattern: 'https://www.fedex.com/fedextrack/?trknbr={tracking}' },
    { value: 'Trendyol Express', label: 'Trendyol Express', urlPattern: 'https://www.trendyolexpress.com/gonderi-takip/{tracking}' },
    { value: 'Hepsijet', label: 'Hepsijet', urlPattern: 'https://www.hepsijet.com/gonderi-takip?trackingNumber={tracking}' },
    { value: 'Kargoist', label: 'Kargoist', urlPattern: 'https://kargoist.com/gonderi-takip/{tracking}' },
    { value: 'Kolay Gelsin', label: 'Kolay Gelsin', urlPattern: 'https://kolaygelsin.com/tr/gonderi-takip?gonderiNo={tracking}' },
    { value: 'Sendeo', label: 'Sendeo', urlPattern: 'https://www.sendeo.com.tr/takip/{tracking}' },
    { value: 'Scotty', label: 'Scotty', urlPattern: 'https://scotty.com.tr/{tracking}' },
    { value: 'Kuryenet', label: 'Kuryenet', urlPattern: 'https://www.kuryenet.com/gonderi-sorgula/{tracking}' },
    { value: 'Horoz Lojistik', label: 'Horoz Lojistik', urlPattern: 'https://www.horozlojistik.com.tr/gonderi-takip/{tracking}' },
    { value: 'Diğer', label: 'Diğer', urlPattern: '' },
];

const getTrackingUrl = (company: string, trackingNumber: string): string => {
    const found = CARGO_COMPANIES.find(c => c.value === company);
    if (found && found.urlPattern) {
        return found.urlPattern.replace('{tracking}', trackingNumber);
    }
    return '';
};

// Status badge helper for shipments
const getStatusBadge = (status: string, hasTrackingNumber: boolean) => {
    let displayStatus = status;
    if (!hasTrackingNumber) {
        displayStatus = 'SENT_TO_ARAS'; // Force "Hazırlanıyor" if no tracking number
    }

    const statusMap: Record<string, { class: string; label: string }> = {
        'PENDING': { class: 'pending', label: 'Bekliyor' },
        'SENT_TO_ARAS': { class: 'sent', label: 'Hazırlanıyor' },
        'IN_TRANSIT': { class: 'in-transit', label: 'Kargoda' },
        'DELIVERED': { class: 'delivered', label: 'Teslim Edildi' },
        'CANCELLED': { class: 'cancelled', label: 'İptal' },
    };
    const info = statusMap[displayStatus] || { class: 'pending', label: displayStatus };
    return <span className={`gj-badge ${info.class}`}>{info.label}</span>;
};

// Order status badge helper
const getOrderStatusBadge = (fulfillmentStatus: string, financialStatus: string) => {
    const isPartial = fulfillmentStatus === 'PARTIALLY_FULFILLED';
    const isFulfilled = fulfillmentStatus === 'FULFILLED';
    const isPartiallyRefunded = financialStatus === 'PARTIALLY_REFUNDED';
    const isPaid = financialStatus === 'PAID';
    const isUnpaid = financialStatus === 'PENDING' || financialStatus === 'UNPAID' || financialStatus === 'AUTHORIZED';

    return (
        <div style={{ display: 'flex', gap: '6px', alignItems: 'center', flexWrap: 'wrap' }}>
            <span className={`gj-badge ${isPartial ? 'partially-fulfilled' : isFulfilled ? 'delivered' : 'pending'}`}>
                {isFulfilled ? 'Kargolandı' : isPartial ? 'Kısmi Tamamlandı' : 'Paket Bekliyor'}
            </span>
            {isPaid && (
                <span className="gj-badge paid" style={{ backgroundColor: '#e8f5e9', color: '#2e7d32' }}>
                    Ödendi
                </span>
            )}
            {isUnpaid && (
                <span className="gj-badge unpaid" style={{ backgroundColor: '#ffebee', color: '#c62828', fontWeight: 600 }}>
                    {financialStatus === 'AUTHORIZED' ? 'Yetkilendirildi' : 'Ödenmedi'}
                </span>
            )}
            {isPartiallyRefunded && (
                <span className="gj-badge cancelled" style={{ backgroundColor: '#fff8e1', color: '#f57f17' }}>
                    Kısmen İade
                </span>
            )}
            {!isPaid && !isUnpaid && !isPartiallyRefunded && financialStatus && (
                <span className="gj-badge pending">
                    {financialStatus}
                </span>
            )}
        </div>
    );
};

export const loader = async ({ request }: LoaderFunctionArgs) => {
    let orders = [];
    let localShipments: any[] = [];
    let deliveredShipments: any[] = [];
    let settings = null;
    let suppliers = [];
    let errors: string[] = [];

    // Date range for the "Teslim Edilenler" tab (empty = default 1-month window).
    const reqUrl = new URL(request.url);
    const fromParam = reqUrl.searchParams.get("from") || "";
    const toParam = reqUrl.searchParams.get("to") || "";
    const searchParam = reqUrl.searchParams.get("search")?.trim() || "";

    try {
        const { admin } = await authenticate.admin(request);

        // 1. Get Orders from Shopify
        try {
            let orderQuery = "(fulfillment_status:unfulfilled OR fulfillment_status:partial) AND (financial_status:paid OR financial_status:partially_refunded) AND (status:open)";

            if (searchParam) {
                const cleanTerm = searchParam.replace(/^#/, "").trim();
                // When searching, do NOT restrict to paid orders, so unpaid orders can also be fetched!
                orderQuery = cleanTerm.includes(" ")
                    ? `"${cleanTerm}"`
                    : `name:${cleanTerm} OR name:#${cleanTerm} OR ${cleanTerm}`;
            }

            const response = await admin.graphql(
                `#graphql
              query getOrders($queryString: String!) {
                orders(first: 50, query: $queryString) {
                  edges {
                    node {
                            id
                            name
                            createdAt
                            displayFulfillmentStatus
                            displayFinancialStatus
                      shippingAddress {
                                firstName
                                lastName
                                address1
                                address2
                                city
                                province
                                zip
                                phone
                            }
                            lineItems(first: 50) {
                        edges {
                          node {
                                        id
                                        title
                                        sku
                                        quantity
                                        fulfillableQuantity
                                    }
                                }
                            }
                        }
                    }
                }
            }`,
                { variables: { queryString: orderQuery } }
            );

            const responseJson = await response.json();

            if (responseJson.data && responseJson.data.orders) {
                orders = responseJson.data.orders.edges.map((edge: any) => edge.node);
            } else {
                console.error("Shopify GraphQL data missing:", JSON.stringify(responseJson));
                errors.push("Siparişler çekilemedi (Shopify Hatası)");
            }
        } catch (e: any) {
            // Enhanced logging to capture graphQLErrors
            const errorDetails = e?.graphQLErrors
                ? JSON.stringify(e.graphQLErrors, null, 2)
                : (e?.message || String(e));
            console.error("Error fetching orders - Full details:", errorDetails);
            console.error("Error object keys:", Object.keys(e || {}));
            errors.push(`Siparişler çekilirken hata: ${e?.message || 'Bilinmeyen hata'}`);
        }

        // 2. Get local shipments
        try {
            const oneMonthAgo = new Date();
            oneMonthAgo.setMonth(oneMonthAgo.getMonth() - 1);

            // Default 1-month window. Used for the order cross-referencing and the
            // "Takip No Bekleyenler" / "Kargolananlar" tabs.
            localShipments = await prisma.shipment.findMany({
                where: { createdAt: { gte: oneMonthAgo } },
                orderBy: { createdAt: 'desc' },
                take: 1000 // Güvenlik amaçlı 1000 limiti, genelde 1 ayı kaplar
            });

            // "Teslim Edilenler" tab dataset. When a date range is given we filter on
            // updatedAt (which reflects the delivery time, since the status flips to
            // DELIVERED on that update) and drop the default 1-month window so older
            // deliveries can be listed too. Kept separate from localShipments so the
            // range filter does not affect the other tabs / order matching.
            const deliveredUpdatedAt: any = {};
            if (fromParam) deliveredUpdatedAt.gte = new Date(`${fromParam}T00:00:00`);
            if (toParam) deliveredUpdatedAt.lte = new Date(`${toParam}T23:59:59.999`);
            if (!fromParam && !toParam) deliveredUpdatedAt.gte = oneMonthAgo;

            deliveredShipments = await prisma.shipment.findMany({
                where: { status: 'DELIVERED', updatedAt: deliveredUpdatedAt },
                orderBy: { updatedAt: 'desc' },
                take: 1000
            });

            // Enrich both datasets with customer names from Shopify.
            // Done in its own try/catch so an enrichment failure (e.g. Shopify API
            // hiccup) degrades gracefully to "Bilinmiyor" names instead of hiding
            // the whole shipment list behind a database error.
            const toGid = (orderId: string) => orderId.startsWith("gid://") ? orderId : `gid://shopify/Order/${orderId}`;
            try {
                const allShipments = [...localShipments, ...deliveredShipments];
                if (allShipments.length > 0) {
                    const uniqueIds = Array.from(new Set(allShipments.map((s: any) => toGid(s.orderId))));

                    // Shopify's nodes(ids:) query accepts at most 250 ids, so query in chunks.
                    const orderMap: Record<string, any> = {};
                    const CHUNK = 250;
                    for (let i = 0; i < uniqueIds.length; i += CHUNK) {
                        const idsChunk = uniqueIds.slice(i, i + CHUNK);
                        const nodesResponse = await admin.graphql(
                            `#graphql
                            query getOrders($ids: [ID!]!) {
                              nodes(ids: $ids) {
                                ... on Order {
                                  id
                                  customer {
                                    firstName
                                    lastName
                                  }
                                }
                              }
                            }`,
                            { variables: { ids: idsChunk } }
                        );

                        const nodesJson = await nodesResponse.json();
                        (nodesJson.data?.nodes || []).forEach((node: any) => {
                            if (node && node.id) orderMap[node.id] = node.customer;
                        });
                    }

                    const enrich = (s: any) => {
                        const customer = orderMap[toGid(s.orderId)];
                        return { ...s, customerName: customer ? `${customer.firstName} ${customer.lastName}` : "Bilinmiyor" };
                    };
                    localShipments = localShipments.map(enrich);
                    deliveredShipments = deliveredShipments.map(enrich);
                }
            } catch (enrichError) {
                console.error("Error enriching shipments with customer names:", enrichError);
                // Leave the shipments as-is (without customer names) rather than failing.
                localShipments = localShipments.map((s: any) => ({ ...s, customerName: s.customerName || "Bilinmiyor" }));
                deliveredShipments = deliveredShipments.map((s: any) => ({ ...s, customerName: s.customerName || "Bilinmiyor" }));
            }
        } catch (e) {
            console.error("Error fetching shipments:", e);
            errors.push("Geçmiş gönderiler yüklenemedi (Veritabanı Hatası)");
        }

        // 2.5 Filter out orders that already have a local shipment record
        // This ensures orders already "staged" don't appear in the "New Orders" tab
        const shippedOrderIds = new Set(localShipments.map((s: any) => 
            s.orderId.startsWith("gid://") ? s.orderId : `gid://shopify/Order/${s.orderId}`
        ));

        const filteredOrders = searchParam
            ? orders
            : orders.filter((order: any) => !shippedOrderIds.has(order.id));

        // 3. Get Settings and Suppliers
        try {
            settings = await prisma.arasKargoSettings.findFirst();
            suppliers = await prisma.supplier.findMany();
        } catch (e) {
            console.error("Error fetching settings/suppliers:", e);
            errors.push("Ayarlar yüklenemedi.");
        }

        return json({
            orders: filteredOrders,
            localShipments,
            deliveredShipments,
            settings,
            suppliers,
            errors,
            dateFrom: fromParam,
            dateTo: toParam,
            searchQuery: searchParam
        });
    } catch (error) {
        console.error("Critical Loader Error:", error);
        // Even if auth fails or catastrophic error, try not to crash
        return json({
            orders: [],
            localShipments: [],
            deliveredShipments: [],
            settings: null,
            suppliers: [],
            errors: ["Kritik Sistem Hatası: " + (error as Error).message],
            dateFrom: fromParam,
            dateTo: toParam,
            searchQuery: searchParam
        });
    }
};

export const action = async ({ request }: ActionFunctionArgs) => {
    const { admin, session } = await authenticate.admin(request);
    const formData = await request.formData();
    const intent = formData.get("intent");

    if (intent === "createShipment") {
        console.log("Action received: createShipment");
        const orderId = formData.get("orderId") as string;
        const orderName = formData.get("orderName") as string;
        const supplierId = formData.get("supplierId") as string;
        const itemsJson = formData.get("items") as string; // JSON string of items to ship
        const shippingAddressJson = formData.get("shippingAddress") as string;
        const pieceCount = parseInt(formData.get("pieceCount") as string) || 1;

        console.log(`Processing shipment for ${orderName}, Supplier: ${supplierId}, Pieces: ${pieceCount} `);

        const items = JSON.parse(itemsJson);
        const shippingAddress = JSON.parse(shippingAddressJson);

        const supplier = await prisma.supplier.findUnique({ where: { id: supplierId } });
        const settings = await prisma.arasKargoSettings.findFirst();

        if (!supplier || !settings) {
            console.error("Supplier or Settings not found");
            return json({ status: "error", message: "Tedarikçi veya Ayarlar bulunamadı." });
        }

        // 1. Call Aras Kargo API
        const result = await sendPackageToAras({
            orderNumber: orderName,
            items: items.map((i: any) => ({ title: i.title, quantity: i.quantity })),
            shippingAddress: {
                firstName: shippingAddress.firstName,
                lastName: shippingAddress.lastName,
                address1: shippingAddress.address1,
                address2: shippingAddress.address2,
                city: shippingAddress.city,
                province: shippingAddress.province,
                phone: shippingAddress.phone || "",
                zip: shippingAddress.zip
            },
            supplier: {
                name: supplier.name,
                supplierCode: supplier.supplierCode,
                arasAddressId: supplier.arasAddressId
            },
            pieceCount: pieceCount
        }, settings);

        if (!result.success) {
            return json({ status: "error", message: result.message });
        }

        // 1.5. Try to get Real Tracking Number immediately
        let trackingNumber = null;
        if (result.mok) {
            const statusResult = await getShipmentStatus(result.mok, settings);
            if (statusResult.success && statusResult.trackingNumber) {
                trackingNumber = statusResult.trackingNumber;
            }
        }

        // 2. Save Shipment to DB
        const shipment = await prisma.shipment.create({
            data: {
                orderId,
                orderNumber: orderName,
                mok: result.mok || "",
                supplierId: supplier.id,
                supplierName: supplier.name,
                addressId: supplier.arasAddressId,
                pieceCount: pieceCount, // FIX: Use the variable, not hardcoded 1
                status: "SENT_TO_ARAS",
                trackingNumber: trackingNumber, // Save if found
                items: {
                    create: items.map((i: any) => ({
                        lineItemId: i.id,
                        sku: i.sku || "",
                        title: i.title,
                        quantity: i.quantity
                    }))
                }
            }
        });

        // 3. Create Fulfillment Logic has been moved to updateShipmentAndShopify
        // We now intentionally DO NOT create a fulfillment immediately.
        // This keeps the Shopify status as "Unfulfilled" until we get a Tracking Number.
        // This satisfies the user request to show "Hazırlanıyor" (Unfulfilled) instead of "Gönderildi" initially.
        console.log("Shipment created in DB. Shopify fulfillment delayed until tracking number is available.");

        return json({ status: "success", message: result.message });
    }

    if (intent === "getBarcode") {
        const shipmentId = formData.get("shipmentId") as string;
        const shipment = await prisma.shipment.findUnique({ where: { id: shipmentId } });

        if (!shipment || !shipment.mok) {
            return json({ status: "error", message: "Gönderi bulunamadı." });
        }

        const settings = await prisma.arasKargoSettings.findFirst();
        if (!settings) {
            return json({ status: "error", message: "Ayarlar eksik." });
        }

        // Call getBarcode (imported from service)
        const result = await getBarcode(shipment.mok, settings);

        if (result.success && result.barcodeBase64) {
            return json({ status: "success", message: "Barkod alındı", barcodeBase64: result.barcodeBase64 });
        } else {
            return json({ status: "error", message: result.message });
        }
    }

    const createShopifyFulfillment = async (shipment: any, shipmentItems: any[], trackingNumber: string | null, admin: any) => {
        try {
            // 1. Get Fulfillment Order
            const foQuery = await admin.graphql(`#graphql
                query getFulfillmentOrder($id: ID!) {
                  order(id: $id) {
                    fulfillmentOrders(first: 10) {
                      edges {
                        node {
                          id
                          status
                          lineItems(first: 50) {
                            edges {
                              node {
                                id
                                lineItem { id }
                              }
                            }
                          }
                        }
                      }
                    }
                  }
                }
             `, { variables: { id: `gid://shopify/Order/${shipment.orderId}` } });

            const foData = await foQuery.json();
            const fulfillmentOrders = foData.data?.order?.fulfillmentOrders?.edges?.map((e: any) => e.node) || [];

            // Find open fulfillment order
            const fulfillmentOrder = fulfillmentOrders.find((fo: any) =>
                ['OPEN', 'IN_PROGRESS', 'SCHEDULED'].includes(fo.status)
            );

            if (!fulfillmentOrder) {
                return { success: false, message: "Açık Fulfillment Order bulunamadı." };
            }

            // Map items
            const fulfillmentOrderLineItems = shipmentItems.map((item: any) => {
                const foLineItem = fulfillmentOrder.lineItems.edges.find((edge: any) =>
                    edge.node.lineItem.id === item.lineItemId || edge.node.lineItem.id === `gid://shopify/LineItem/${item.lineItemId}`
                );
                return foLineItem ? { id: foLineItem.node.id, quantity: item.quantity } : null;
            }).filter(Boolean);

            if (fulfillmentOrderLineItems.length === 0) {
                return { success: false, message: "Eşleşen ürün bulunamadı." };
            }

            const trackingInfo = trackingNumber ? {
                company: "Aras Kargo",
                number: trackingNumber,
                url: `http://kargotakip.araskargo.com.tr/mainpage.aspx?code=${trackingNumber}`
            } : undefined;

            const mutation = await admin.graphql(`#graphql
                mutation fulfillmentCreate($fulfillment: FulfillmentV2Input!) {
                  fulfillmentCreateV2(fulfillment: $fulfillment) {
                    fulfillment { id status }
                    userErrors { field message }
                  }
                }
             `, {
                variables: {
                    fulfillment: {
                        lineItemsByFulfillmentOrder: [{
                            fulfillmentOrderId: fulfillmentOrder.id,
                            fulfillmentOrderLineItems: fulfillmentOrderLineItems
                        }],
                        trackingInfo: trackingInfo,
                        notifyCustomer: true
                    }
                }
            });

            const mData = await mutation.json();
            const userErrors = mData.data?.fulfillmentCreateV2?.userErrors;

            if (userErrors && userErrors.length > 0) {
                return { success: false, message: "Shopify Hata: " + userErrors[0].message };
            }

            return { success: true, message: "Fulfillment created" };

        } catch (e) {
            console.error("Create Fulfillment Error:", e);
            return { success: false, message: "Fulfillment hatası: " + (e as Error).message };
        }
    };

    // Helper for updating a single shipment (DB + Shopify)
    const updateShipmentAndShopify = async (shipment: any, trackingNumber: string, admin: any) => {
        // 1. Update DB
        await prisma.shipment.update({
            where: { id: shipment.id },
            data: {
                trackingNumber: trackingNumber,
                status: "IN_TRANSIT"
            }
        });

        // 2. Update Shopify Fulfillment
        try {
            const fulfillmentQuery = await admin.graphql(
                `#graphql
                query getFulfillmentId($id: ID!) {
                    order(id: $id) {
                        fulfillments(first: 10) {
                            id
                            status
                            trackingInfo {
                                number
                                company
                            }
                            fulfillmentLineItems(first: 50) {
                                edges {
                                    node {
                                        id
                                        lineItem {
                                            id
                                        }
                                    }
                                }
                            }
                        }
                    }
                }`,
                { variables: { id: `gid://shopify/Order/${shipment.orderId}` } }
            );

            const fData = await fulfillmentQuery.json();
            const fulfillments = fData.data?.order?.fulfillments || [];

            // Fetch shipment items from DB to match
            const shipmentItems = await prisma.shipmentItem.findMany({
                where: { shipmentId: shipment.id }
            });

            // Filter out cancelled fulfillments
            const activeFulfillments = fulfillments.filter((f: any) => f.status !== 'CANCELLED');

            if (activeFulfillments.length === 0) {
                console.log("No active fulfillment, attempting creation with tracking number...");
                return await createShopifyFulfillment(shipment, shipmentItems, trackingNumber, admin);
            }

            // Find the fulfillment that contains the items in this shipment
            let targetFulfillment = activeFulfillments.find((f: any) => {
                const fInfos = f.fulfillmentLineItems.edges.map((e: any) => e.node.lineItem.id);
                // Check intersection
                const hasItems = shipmentItems.some(sItem =>
                    fInfos.includes(sItem.lineItemId) || fInfos.includes(`gid://shopify/LineItem/${sItem.lineItemId}`)
                );
                return hasItems;
            });

            // Fallback: If strict item match failed, try tracking number match (MOK)
            if (!targetFulfillment && shipment.mok) {
                targetFulfillment = activeFulfillments.find((f: any) =>
                    f.trackingInfo?.some((t: any) => t.number === shipment.mok)
                );
            }

            // Fallback 2: If only one active fulfillment exists, use it
            if (!targetFulfillment && activeFulfillments.length === 1) {
                targetFulfillment = activeFulfillments[0];
            }

            if (targetFulfillment) {
                const mutationResponse = await admin.graphql(
                    `#graphql
                    mutation fulfillmentTrackingInfoUpdate($fulfillmentId: ID!, $trackingInfoInput: FulfillmentTrackingInput!, $notifyCustomer: Boolean) {
                        fulfillmentTrackingInfoUpdate(fulfillmentId: $fulfillmentId, trackingInfoInput: $trackingInfoInput, notifyCustomer: $notifyCustomer) {
                            fulfillment {
                                id
                                status
                                trackingInfo {
                                    number
                                }
                            }
                            userErrors {
                                field
                                message
                            }
                        }
                    }`,
                    {
                        variables: {
                            fulfillmentId: targetFulfillment.id,
                            trackingInfoInput: {
                                company: "Aras Kargo",
                                number: trackingNumber,
                                url: `http://kargotakip.araskargo.com.tr/mainpage.aspx?code=${trackingNumber}`
                            },
                            notifyCustomer: true
                        }
                    }
                );

                const mutationData = await mutationResponse.json();
                const userErrors = mutationData.data?.fulfillmentTrackingInfoUpdate?.userErrors;

                if (userErrors && userErrors.length > 0) {
                    const errorMsg = userErrors.map((e: any) => e.message).join(", ");
                    return { success: false, message: `Shopify Hatası: ${errorMsg}. (DB Güncellendi)` };
                }
            } else {
                return { success: false, message: "Eşleşen Shopify gönderimi bulunamadı. (DB Güncellendi)" };
            }
        } catch (err) {
            console.error("Shopify Sync Error:", err);
            // Parse error message if possible
            let errorMsg = "Shopify güncellenirken hata oluştu.";
            if (err instanceof Error) errorMsg += " (" + err.message + ")";
            return { success: false, message: errorMsg + " DB güncellendi." };
        }
        return { success: true, trackingNumber: trackingNumber };
    };

    // Helper for updating a single shipment with custom cargo company
    const updateShipmentAndShopifyWithCompany = async (
        shipment: any,
        trackingNumber: string,
        cargoCompany: string,
        trackingUrl: string,
        admin: any,
        notifyCustomer: boolean = true
    ) => {
        // 1. Update DB
        await prisma.shipment.update({
            where: { id: shipment.id },
            data: {
                trackingNumber: trackingNumber,
                status: "IN_TRANSIT"
            }
        });

        // 2. Update Shopify Fulfillment
        try {
            const fulfillmentQuery = await admin.graphql(
                `#graphql
                query getFulfillmentId($id: ID!) {
                    order(id: $id) {
                        fulfillments(first: 10) {
                            id
                            status
                            trackingInfo {
                                number
                                company
                            }
                            fulfillmentLineItems(first: 50) {
                                edges {
                                    node {
                                        id
                                        lineItem {
                                            id
                                        }
                                    }
                                }
                            }
                        }
                    }
                }`,
                { variables: { id: `gid://shopify/Order/${shipment.orderId}` } }
            );

            const fData = await fulfillmentQuery.json();
            const fulfillments = fData.data?.order?.fulfillments || [];
            const activeFulfillments = fulfillments.filter((f: any) => f.status !== 'CANCELLED');

            if (activeFulfillments.length === 0) {
                return { success: false, message: "Shopify'da aktif gönderim bulunamadı. Veritabanı güncellendi." };
            }

            // Find matching fulfillment
            const shipmentItems = await prisma.shipmentItem.findMany({
                where: { shipmentId: shipment.id }
            });

            let targetFulfillment = activeFulfillments.find((f: any) => {
                const fInfos = f.fulfillmentLineItems.edges.map((e: any) => e.node.lineItem.id);
                return shipmentItems.some(sItem =>
                    fInfos.includes(sItem.lineItemId) || fInfos.includes(`gid://shopify/LineItem/${sItem.lineItemId}`)
                );
            });

            if (!targetFulfillment && shipment.mok) {
                targetFulfillment = activeFulfillments.find((f: any) =>
                    f.trackingInfo?.some((t: any) => t.number === shipment.mok)
                );
            }

            if (!targetFulfillment && activeFulfillments.length === 1) {
                targetFulfillment = activeFulfillments[0];
            }

            if (targetFulfillment) {
                const mutationResponse = await admin.graphql(
                    `#graphql
                    mutation fulfillmentTrackingInfoUpdate($fulfillmentId: ID!, $trackingInfoInput: FulfillmentTrackingInput!, $notifyCustomer: Boolean) {
                        fulfillmentTrackingInfoUpdate(fulfillmentId: $fulfillmentId, trackingInfoInput: $trackingInfoInput, notifyCustomer: $notifyCustomer) {
                            fulfillment {
                                id
                                status
                                trackingInfo {
                                    number
                                }
                            }
                            userErrors {
                                field
                                message
                            }
                        }
                    }`,
                    {
                        variables: {
                            fulfillmentId: targetFulfillment.id,
                            trackingInfoInput: {
                                company: cargoCompany,
                                number: trackingNumber,
                                url: trackingUrl || undefined
                            },
                            notifyCustomer: notifyCustomer
                        }
                    }
                );

                const mutationData = await mutationResponse.json();
                const userErrors = mutationData.data?.fulfillmentTrackingInfoUpdate?.userErrors;

                if (userErrors && userErrors.length > 0) {
                    const errorMsg = userErrors.map((e: any) => e.message).join(", ");
                    return { success: false, message: `Shopify Hatası: ${errorMsg}. (DB Güncellendi)` };
                }
            } else {
                return { success: false, message: "Eşleşen Shopify gönderimi bulunamadı. (DB Güncellendi)" };
            }
        } catch (err) {
            console.error("Shopify Sync Error:", err);
            let errorMsg = "Shopify güncellenirken hata oluştu.";
            if (err instanceof Error) errorMsg += " (" + err.message + ")";
            return { success: false, message: errorMsg + " DB güncellendi." };
        }
        return { success: true, trackingNumber: trackingNumber };
    };

    const updateShopifyOrderToDelivered = async (orderId: string, admin: any, session: any, shipmentTrackingNumber?: string): Promise<{ success: boolean; message: string }> => {
        try {
            // Normalize the order id: shipment.orderId may be stored either as a raw
            // numeric id ("123") or as a full GID ("gid://shopify/Order/123").
            // Building "gid://shopify/Order/${orderId}" on top of an existing GID
            // produces a malformed id and the order query returns null, which is why
            // the delivery sync silently did nothing for UI-created shipments.
            const numericOrderId = String(orderId).includes('/') ? String(orderId).split('/').pop() : String(orderId);
            const orderGid = `gid://shopify/Order/${numericOrderId}`;

            console.log(`[Shopify Sync] Updating order ${numericOrderId} status to DELIVERED...`);

            // 1. Get Fulfillment(s) via GraphQL
            const fulfillmentQuery = await admin.graphql(`
                #graphql
                query getFulfillments($id: ID!) {
                    order(id: $id) {
                        fulfillments {
                            id
                            status
                            displayStatus
                            trackingInfo {
                                number
                            }
                        }
                    }
                }
            `, {
                variables: { id: orderGid }
            });

            const fulfillmentData = await fulfillmentQuery.json();
            const fulfillments = fulfillmentData.data?.order?.fulfillments || [];

            if (fulfillments.length === 0) {
                console.log(`[Shopify Sync] No fulfillments found for order ${numericOrderId}`);
                return { success: false, message: "Shopify'da fulfillment (gönderim) bulunamadı. Sipariş henüz Shopify'da kargolandı olarak işaretlenmemiş olabilir." };
            }

            // Find valid fulfillment (not cancelled). Default to first active fulfillment.
            let fulfillment = fulfillments.find((f: any) => f.status !== 'CANCELLED');

            // If we have a tracking number, try to find the specific matching fulfillment
            if (shipmentTrackingNumber) {
                const matchingFulfillment = fulfillments.find((f: any) =>
                    f.status !== 'CANCELLED' &&
                    f.trackingInfo &&
                    f.trackingInfo.some((t: any) => t.number === shipmentTrackingNumber)
                );

                if (matchingFulfillment) {
                    fulfillment = matchingFulfillment;
                    console.log(`[Shopify Sync] Found matching fulfillment by tracking number: ${shipmentTrackingNumber}`);
                }
            }

            if (!fulfillment) {
                console.log(`[Shopify Sync] No active fulfillment found for order ${numericOrderId}`);
                return { success: false, message: "Aktif fulfillment bulunamadı (hepsi iptal edilmiş olabilir)." };
            }

            // Already delivered? Nothing to do.
            if (fulfillment.displayStatus === 'DELIVERED') {
                console.log(`[Shopify Sync] Fulfillment ${fulfillment.id} already DELIVERED.`);
                return { success: true, message: "Shopify zaten 'Teslim Edildi' durumunda." };
            }

            // 2. Create the delivery fulfillment event via GraphQL (returns userErrors).
            const mutationResponse = await admin.graphql(`
                #graphql
                mutation fulfillmentEventCreate($fulfillmentEvent: FulfillmentEventInput!) {
                    fulfillmentEventCreate(fulfillmentEvent: $fulfillmentEvent) {
                        fulfillmentEvent { id status }
                        userErrors { field message }
                    }
                }
            `, {
                variables: {
                    fulfillmentEvent: {
                        fulfillmentId: fulfillment.id,
                        status: "DELIVERED"
                    }
                }
            });

            const mData = await mutationResponse.json();

            // Surface GraphQL-level errors (e.g. permission/scope problems)
            if (mData.errors && mData.errors.length > 0) {
                const msg = mData.errors.map((e: any) => e.message).join(", ");
                console.error("[Shopify Sync] GraphQL errors:", msg);
                return { success: false, message: `Shopify GraphQL hatası: ${msg}` };
            }

            const userErrors = mData.data?.fulfillmentEventCreate?.userErrors || [];
            if (userErrors.length > 0) {
                const msg = userErrors.map((e: any) => e.message).join(", ");
                console.error("[Shopify Sync] fulfillmentEventCreate userErrors:", msg);
                return { success: false, message: `Shopify hatası: ${msg}` };
            }

            console.log(`[Shopify Sync] Order ${numericOrderId} fulfillment ${fulfillment.id} marked DELIVERED.`);
            return { success: true, message: "Shopify 'Teslim Edildi' olarak işaretlendi." };

        } catch (e) {
            console.error("[Shopify Sync] Error updating fulfillment status:", e);
            return { success: false, message: "Shopify güncellenirken hata: " + (e instanceof Error ? e.message : String(e)) };
        }
    };

    // Helper for updating a single shipment
    const checkAndUpdateShipment = async (shipment: any, settings: any, admin: any) => {
        if (!shipment.mok) return { success: false, message: "MÖK yok" };

        const result = await getShipmentStatus(shipment.mok, settings);

        if (result.success && result.trackingNumber) {
            return await updateShipmentAndShopify(shipment, result.trackingNumber, admin);
        }
        return { success: false, message: result.message };
    };

    if (intent === "manualUpdateTracking") {
        const shipmentId = formData.get("shipmentId") as string;
        const trackingNumber = formData.get("trackingNumber") as string;
        const cargoCompany = formData.get("cargoCompany") as string || "Aras Kargo";
        const notifyCustomer = formData.get("notifyCustomer") !== "false";

        if (!trackingNumber) return json({ status: "error", message: "Takip numarası girilmedi." });

        const shipment = await prisma.shipment.findUnique({ where: { id: shipmentId } });
        if (!shipment) return json({ status: "error", message: "Gönderi bulunamadı." });

        const trackingUrl = getTrackingUrl(cargoCompany, trackingNumber);
        const result = await updateShipmentAndShopifyWithCompany(shipment, trackingNumber, cargoCompany, trackingUrl, admin, notifyCustomer);
        if (result.success) {
            return json({ status: "success", message: `Takip no kaydedildi: ${result.trackingNumber}` });
        } else {
            return json({ status: "error", message: result.message || "Bir hata oluştu." });
        }
    }

    if (intent === "manualUpdateStatus") {
        const shipmentId = formData.get("shipmentId") as string;
        const newStatus = formData.get("newStatus") as string;
        
        await prisma.shipment.update({
            where: { id: shipmentId },
            data: { status: newStatus as any }
        });

        return json({ status: "success", message: "Gönderi durumu güncellendi." });
    }
    if (intent === "updateStatus") {
        const shipmentId = formData.get("shipmentId") as string;
        const shipment = await prisma.shipment.findUnique({ 
            where: { id: shipmentId },
            include: { items: true }
        });
        if (!shipment) return json({ status: "error", message: "Gönderi bulunamadı." });

        const settings = await prisma.arasKargoSettings.findFirst();
        if (!settings) return json({ status: "error", message: "Ayarlar bulunamadı." });

        const result = await getShipmentStatus(shipment.mok, settings);

        if (result.success && result.trackingNumber) {
            // Automatically update DB and Shopify if tracking number is found
            const syncResult = await updateShipmentAndShopify(shipment, result.trackingNumber, admin);
            if (syncResult.success) {
                return json({ status: "success", message: `Takip no güncellendi ve Shopify'a işlendi: ${result.trackingNumber}` });
            } else {
                return json({ status: "success", message: `Takip no bulundu (${result.trackingNumber}) ancak Shopify güncellenemedi: ${syncResult.message}` });
            }
        } else {
            return json({ status: "error", message: result.message || "Henüz takip bilgisi oluşmamış." });
        }
    }

    if (intent === "bulkUpdateStatus") {
        const settings = await prisma.arasKargoSettings.findFirst();
        if (!settings) return json({ status: "error", message: "Ayarlar bulunamadı." });

        // 1. Fetch shipments missing tracking numbers (Batch of 100)
        const pendingShipments = await prisma.shipment.findMany({
            where: {
                trackingNumber: null
            },
            orderBy: { createdAt: 'desc' },
            take: 100
        });

        if (pendingShipments.length === 0) {
            // Check if there are any 'SENT_TO_ARAS' that might need Shopify sync anyway
            const unsyncedShipments = await prisma.shipment.findMany({
                where: { status: "SENT_TO_ARAS" },
                take: 50
            });
            
            if (unsyncedShipments.length === 0) {
                return json({ status: "success", message: "Güncellenecek gönderi yok." });
            }
        }

        let updatedCount = 0;
        let shopifySyncedCount = 0;

        for (const shipment of pendingShipments) {
            const result = await checkAndUpdateShipment(shipment, settings, admin);
            if (result.success) {
                updatedCount++;
            } else {
                // If tracking number still not found, check if it's 'Unfulfilled' in Shopify and fix it
                // This addresses the "appears as new order" issue
                try {
                    const shipmentItems = await prisma.shipmentItem.findMany({ where: { shipmentId: shipment.id } });
                    const fulfillmentCheck = await createShopifyFulfillment(shipment, shipmentItems, null, admin);
                    if (fulfillmentCheck.success) shopifySyncedCount++;
                } catch (e) {
                    console.error("Shopify sync error in bulk update:", e);
                }
            }
        }

        let msg = `${updatedCount} adet takip nosu güncellendi.`;
        if (shopifySyncedCount > 0) msg += ` ${shopifySyncedCount} adet Shopify fulfillment senkronize edildi.`;
        
        return json({ status: "success", message: msg });
    }

    if (intent === "deleteShipment") {
        const shipmentId = formData.get("shipmentId") as string;
        try {
            // Fix foreign key constraint by deleting items first
            await prisma.shipmentItem.deleteMany({ where: { shipmentId: shipmentId } });
            await prisma.shipment.delete({ where: { id: shipmentId } });
            return json({ status: "success", message: "Gönderi silindi." });
        } catch (error) {
            console.error("Delete Shipment Error:", error);
            return json({ status: "error", message: "Silme işlemi başarısız: " + (error as any).message });
        }
    }

    // Check delivery status for shipments with tracking number
    // Check delivery status for shipments with MOK (Integration Code)
    if (intent === "checkDeliveryStatus") {
        const shipmentId = formData.get("shipmentId") as string;
        const shipment = await prisma.shipment.findUnique({ where: { id: shipmentId } });

        if (!shipment) {
            return json({ status: "error", message: "Gönderi bulunamadı." });
        }

        // Use MOK (Integration Code) - it is mandatory in schema
        if (!shipment.mok) {
            return json({ status: "error", message: "MÖK (Entegrasyon Kodu) bulunamadı." });
        }

        const settings = await prisma.arasKargoSettings.findFirst();
        if (!settings) {
            return json({ status: "error", message: "Ayarlar bulunamadı." });
        }

        // Prefer querying by tracking number (QueryType 2) which returns the live
        // delivery status; fall back to MÖK (QueryType 1) when there is no tracking number.
        const result = await getDeliveryStatusSmart(
            { mok: shipment.mok, trackingNumber: shipment.trackingNumber },
            settings
        );

        if (result.success) {
            // Update shipment status in DB and tracking number if found
            const newStatus = result.status === 'DELIVERED' ? 'DELIVERED' : (result.status === 'IN_TRANSIT' ? 'IN_TRANSIT' : shipment.status);

            // If tracking number came from API response (via MOK), save it
            const trackingNumberToUse = result.trackingNumber || shipment.trackingNumber;

            const updateData: any = { status: newStatus };
            if (result.trackingNumber && !shipment.trackingNumber) {
                updateData.trackingNumber = result.trackingNumber;
            }

            await prisma.shipment.update({
                where: { id: shipmentId },
                data: updateData
            });

            // If delivered, update Shopify fulfillment status
            let shopifyMessage = "";
            if (result.status === 'DELIVERED' && shipment.orderId) {
                const shopifyResult = await updateShopifyOrderToDelivered(shipment.orderId, admin, session, trackingNumberToUse || undefined);
                shopifyMessage = shopifyResult.success
                    ? ` ${shopifyResult.message}`
                    : ` ⚠️ Shopify güncellenemedi: ${shopifyResult.message}`;
            }

            const statusLabel = result.status === 'DELIVERED' ? 'Teslim Edildi' :
                result.status === 'IN_TRANSIT' ? 'Kargoda' : 'Bilinmiyor';
            return json({
                status: "success",
                message: `Durum: ${statusLabel}.${shopifyMessage}`,
                deliveryStatus: result.status
            });
        } else {
            return json({ status: "error", message: result.message });
        }
    }

    // Bulk check delivery status for all shipments with tracking numbers
    if (intent === "bulkCheckDeliveryStatus") {
        const settings = await prisma.arasKargoSettings.findFirst();
        if (!settings) {
            return json({ status: "error", message: "Ayarlar bulunamadı." });
        }

        const shipmentsToCheck = await prisma.shipment.findMany({
            where: {
                trackingNumber: { not: null },
                status: { not: 'DELIVERED' } // Only check if not already delivered
            },
            take: 100
        });

        // Background script to fix any 'no tracking' items that got corrupted to IN_TRANSIT/DELIVERED
        await prisma.shipment.updateMany({
            where: {
                trackingNumber: null,
                status: { in: ['IN_TRANSIT', 'DELIVERED'] }
            },
            data: { status: 'SENT_TO_ARAS' }
        });

        if (shipmentsToCheck.length === 0) {
            return json({ status: "success", message: "Kontrol edilecek gönderi yok." });
        }

        let deliveredCount = 0;
        let inTransitCount = 0;
        let shopifyFailCount = 0;

        for (const shipment of shipmentsToCheck) {
            if (!shipment.mok && !shipment.trackingNumber) continue;

            const result = await getDeliveryStatusSmart(
                { mok: shipment.mok, trackingNumber: shipment.trackingNumber },
                settings
            );

            if (result.success) {
                const newStatus = result.status === 'DELIVERED' ? 'DELIVERED' :
                    result.status === 'IN_TRANSIT' ? 'IN_TRANSIT' : shipment.status;

                // Track if we need to update things other than status
                const trackingNumberFromApi = (result as any).trackingNumber;

                // If tracking number came from API response (via MOK), save it if we don't have it
                const trackingNumberToUse = trackingNumberFromApi || shipment.trackingNumber;

                // Check if status changed OR if we found a tracking number where we didn't have one
                const shouldUpdate = newStatus !== shipment.status || (trackingNumberFromApi && !shipment.trackingNumber);

                if (shouldUpdate) {

                    const updateData: any = { status: newStatus };
                    if (trackingNumberFromApi && !shipment.trackingNumber) {
                        updateData.trackingNumber = trackingNumberFromApi;
                    }

                    await prisma.shipment.update({
                        where: { id: shipment.id },
                        data: updateData
                    });

                    // If delivered, update Shopify fulfillment status
                    if (newStatus === 'DELIVERED' && shipment.orderId) {
                        const shopifyResult = await updateShopifyOrderToDelivered(shipment.orderId, admin, session, trackingNumberToUse || undefined);
                        if (!shopifyResult.success) shopifyFailCount++;
                    }

                    if (result.status === 'DELIVERED') deliveredCount++;
                    if (result.status === 'IN_TRANSIT') inTransitCount++;
                }
            }
        }

        return json({
            status: "success",
            message: `${deliveredCount} teslim edildi, ${inTransitCount} kargoda olarak güncellendi.` +
                (shopifyFailCount > 0 ? ` ⚠️ ${shopifyFailCount} gönderide Shopify 'Teslim Edildi' güncellemesi başarısız (loglara bakın).` : ``)
        });
    }

    return null;
};

export default function Shipments() {
    const { orders, localShipments, deliveredShipments, suppliers, errors, dateFrom, dateTo, searchQuery } = useLoaderData<typeof loader>();
    const fetcher = useFetcher();
    const navigate = useNavigate();
    const navigation = useNavigation();

    // Order number search state
    const [orderSearchInput, setOrderSearchInput] = useState<string>(searchQuery || "");

    useEffect(() => {
        setOrderSearchInput(searchQuery || "");
    }, [searchQuery]);

    const handleOrderSearch = () => {
        const term = orderSearchInput.trim();
        const params = new URLSearchParams(window.location.search);
        if (term) {
            params.set("search", term);
        } else {
            params.delete("search");
        }
        const qs = params.toString();
        navigate({ search: qs ? `?${qs}` : "" }, { replace: true });
    };

    const handleClearOrderSearch = () => {
        setOrderSearchInput("");
        const params = new URLSearchParams(window.location.search);
        params.delete("search");
        const qs = params.toString();
        navigate({ search: qs ? `?${qs}` : "" }, { replace: true });
    };

    // Date-range filter for the "Teslim Edilenler" tab (synced with the URL via the loader)
    const [filterFrom, setFilterFrom] = useState<string>(dateFrom || "");
    const [filterTo, setFilterTo] = useState<string>(dateTo || "");

    useEffect(() => {
        setFilterFrom(dateFrom || "");
        setFilterTo(dateTo || "");
    }, [dateFrom, dateTo]);

    const applyDateFilter = () => {
        const params = new URLSearchParams();
        if (filterFrom) params.set("from", filterFrom);
        if (filterTo) params.set("to", filterTo);
        const qs = params.toString();
        navigate({ search: qs ? `?${qs}` : "" }, { replace: true });
    };

    const clearDateFilter = () => {
        setFilterFrom("");
        setFilterTo("");
        navigate({ search: "" }, { replace: true });
    };

    const [selectedOrder, setSelectedOrder] = useState<any | null>(null);
    const [selectedItems, setSelectedItems] = useState<Record<string, boolean>>({});
    const [selectedQuantities, setSelectedQuantities] = useState<Record<string, number>>({});
    const [selectedSupplierId, setSelectedSupplierId] = useState<string>("");
    const [pieceCount, setPieceCount] = useState<number>(1);

    const [selectedManualShipment, setSelectedManualShipment] = useState<any | null>(null);
    const [manualTrackingNo, setManualTrackingNo] = useState("");
    const [selectedCargoCompany, setSelectedCargoCompany] = useState("Aras Kargo");
    const [notifyCustomerOnManual, setNotifyCustomerOnManual] = useState(true);
    
    // Manual status
    const [manualStatusShipment, setManualStatusShipment] = useState<any | null>(null);
    const [manualStatus, setManualStatus] = useState("IN_TRANSIT");

    const [selectedTab, setSelectedTab] = useState(0);
    const [selectedOrderTab, setSelectedOrderTab] = useState(0);

    const orderTabs = [
        {
            id: 'to-package',
            content: 'Paketlenecekler',
            panelID: 'to-package-content',
        },
        {
            id: 'prepared',
            content: 'Hazırlananlar',
            panelID: 'prepared-content',
        },
    ];

    // Filter orders based on local shipment existence
    const ordersToPackage = orders.filter((order: any) => {
        const orderId = order.id.split('/').pop();
        // If there's no local shipment record at all for this order, it's definitely "to package"
        return !localShipments.some((s: any) => s.orderId === orderId || s.orderId === order.id);
    });

    const ordersPrepared = orders.filter((order: any) => {
        const orderId = order.id.split('/').pop();
        // If it has a local shipment that is still waiting for tracking (SENT_TO_ARAS)
        return localShipments.some((s: any) => (s.orderId === orderId || s.orderId === order.id) && s.status === 'SENT_TO_ARAS');
    });

    const currentOrders = searchQuery
        ? orders
        : (selectedOrderTab === 0 ? ordersToPackage : ordersPrepared);

    const tabs = [
        {
            id: 'waiting-tracking',
            content: 'Takip No Bekleyenler',
            panelID: 'waiting-tracking-content',
        },
        {
            id: 'in-transit',
            content: 'Kargolananlar',
            panelID: 'in-transit-content',
        },
        {
            id: 'delivered',
            content: 'Teslim Edilenler',
            panelID: 'delivered-content',
        },
    ];

    const filteredShipments = selectedTab === 2
        // "Teslim Edilenler" uses the date-range-aware dataset from the loader.
        ? deliveredShipments.filter((shipment: any) => !!shipment.trackingNumber && shipment.status === 'DELIVERED')
        : localShipments.filter((shipment: any) => {
            if (selectedTab === 0) {
                return !shipment.trackingNumber;
            }
            // selectedTab === 1
            return !!shipment.trackingNumber && shipment.status !== 'DELIVERED';
        });

    const handleOrderClick = (order: any) => {
        // Extract numeric ID from gid://shopify/Order/12345 format
        const orderId = order.id.split('/').pop();
        navigate(`/app/orders/${orderId}`);
    };

    const handleCreateShipment = () => {
        console.log("Handle Create Shipment Triggered");
        if (!selectedOrder) {
            console.log("No selected order");
            return;
        }
        if (!selectedSupplierId) {
            console.log("No selected supplier");
            shopify.toast.show("Lütfen bir tedarikçi seçin");
            return;
        }

        // Filter items
        const itemsToShip = selectedOrder.lineItems.edges
            .map((e: any) => e.node)
            .filter((node: any) => selectedItems[node.id] && selectedQuantities[node.id] > 0)
            .map((node: any) => ({
                id: node.id,
                title: node.title,
                sku: node.sku,
                quantity: selectedQuantities[node.id]
            }));

        console.log("Items to ship:", itemsToShip);

        if (itemsToShip.length === 0) {
            console.log("No items selected");
            shopify.toast.show("Lütfen gönderilecek ürün seçin");
            return;
        }

        const formData = new FormData();
        formData.append("intent", "createShipment");
        formData.append("orderId", selectedOrder.id);
        formData.append("orderName", selectedOrder.name);
        formData.append("supplierId", selectedSupplierId);
        formData.append("items", JSON.stringify(itemsToShip));
        formData.append("shippingAddress", JSON.stringify(selectedOrder.shippingAddress));
        formData.append("pieceCount", pieceCount.toString());

        console.log("Submitting form data...");
        fetcher.submit(formData, { method: "POST" });
        setSelectedOrder(null); // Close modal
    };

    // Handle barcode response and general messages
    useEffect(() => {
        const data = fetcher.data as any;
        if (!data) return;

        if (data.status === 'error') {
            shopify.toast.show(data.message, { isError: true });
        } else if (data.status === 'success') {
            // If message exists, show it. Even if it's barcode, we can show "Received".
            if (data.message) shopify.toast.show(data.message);
        }

        if (data.barcodeBase64) {
            // Create a link to download or view
            const win = window.open();
            if (win) {
                const isPdf = data.barcodeBase64.startsWith('JVBERi0');
                if (isPdf) {
                    win.document.write(`<iframe src="data:application/pdf;base64,${data.barcodeBase64}" frameborder="0" style="border:0; top:0px; left:0px; bottom:0px; right:0px; width:100%; height:100%;" allowfullscreen></iframe>`);
                } else {
                    try {
                        // If it's base64, decode it. If not, atob will throw.
                        const decoded = atob(data.barcodeBase64.trim());
                        win.document.write(`<pre style="white-space: pre-wrap; word-break: break-all;">${decoded}</pre>`);
                    } catch (e) {
                        // Failed to decode (likely not base64 or contains high-range chars)
                        // Just show the raw content
                        win.document.write(`<pre style="white-space: pre-wrap; word-break: break-all;">${data.barcodeBase64}</pre>`);
                    }
                }
            }
        }
    }, [fetcher.data]);


    return (
        <Page fullWidth>
            <TitleBar title="Kargo İşlemleri" />
            <BlockStack gap="500">
                {errors && errors.length > 0 && (
                    <Banner tone="critical">
                        <p>Aşağıdaki hatalar oluştu:</p>
                        <ul>
                            {errors.map((err, i) => <li key={i}>{err}</li>)}
                        </ul>
                    </Banner>
                )}
                <Layout>
                    <Layout.Section>
                        <div className="gj-card">
                            <div className="gj-card-header" style={{ paddingBottom: '16px' }}>
                                <BlockStack gap="300">
                                    <InlineStack align="space-between" blockAlign="center">
                                        <h3>Sipariş Listesi</h3>
                                        {searchQuery && (
                                            <Badge tone="info">
                                                {`Arama: "${searchQuery}" (${orders.length} sipariş)`}
                                            </Badge>
                                        )}
                                    </InlineStack>

                                    {/* Order Search Box */}
                                    <form onSubmit={(e) => { e.preventDefault(); handleOrderSearch(); }}>
                                        <InlineStack gap="200" blockAlign="center">
                                            <div style={{ flex: 1 }}>
                                                <TextField
                                                    label="Sipariş Numarası Ara"
                                                    labelHidden
                                                    placeholder="Sipariş No Ara (örn: #1001, 26GJ4502)..."
                                                    value={orderSearchInput}
                                                    onChange={setOrderSearchInput}
                                                    autoComplete="off"
                                                    clearButton
                                                    onClearButtonClick={handleClearOrderSearch}
                                                    prefix={<Icon source={SearchIcon} />}
                                                />
                                            </div>
                                            <Button
                                                variant="primary"
                                                icon={SearchIcon}
                                                onClick={handleOrderSearch}
                                                loading={navigation.state === 'loading'}
                                            >
                                                Ara
                                            </Button>
                                            {searchQuery && (
                                                <Button
                                                    variant="secondary"
                                                    onClick={handleClearOrderSearch}
                                                >
                                                    Temizle
                                                </Button>
                                            )}
                                        </InlineStack>
                                    </form>

                                    {!searchQuery ? (
                                        <Tabs tabs={orderTabs} selected={selectedOrderTab} onSelect={setSelectedOrderTab} fitted />
                                    ) : (
                                        <div style={{ padding: '8px 12px', background: '#f4f6f8', borderRadius: '8px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                            <Text as="span" variant="bodySm">
                                                ℹ️ <strong>"{searchQuery}"</strong> araması listeleniyor (Ödenmemiş siparişler dahil).
                                            </Text>
                                            <Button variant="plain" tone="critical" size="micro" onClick={handleClearOrderSearch}>
                                                Filtreyi Kaldır
                                            </Button>
                                        </div>
                                    )}
                                </BlockStack>
                            </div>
                            <div className="gj-card-body">
                                {currentOrders.length === 0 ? (
                                    <Box padding="400">
                                        <BlockStack gap="200" inlineAlign="center">
                                            <Text as="p" tone="subdued">
                                                {searchQuery
                                                    ? `"${searchQuery}" numaralı sipariş bulunamadı. Lütfen sipariş numarasını kontrol edip tekrar deneyin.`
                                                    : "Bu kategoride sipariş bulunamadı."}
                                            </Text>
                                            {searchQuery && (
                                                <Button size="micro" onClick={handleClearOrderSearch}>
                                                    Tüm Siparişleri Göster
                                                </Button>
                                            )}
                                        </BlockStack>
                                    </Box>
                                ) : (
                                    <div style={{ overflowX: 'auto' }}>
                                        <table className="gj-table">
                                            <thead>
                                                <tr>
                                                    <th className="gj-col-no">#</th>
                                                    <th>Tarih</th>
                                                    <th>Sipariş No</th>
                                                    <th>Müşteri Adı</th>
                                                    <th>Durum</th>
                                                    <th style={{ textAlign: 'right' }}>İşlem</th>
                                                </tr>
                                            </thead>
                                            <tbody>
                                                {currentOrders.map((item: any, index: number) => {
                                                    const { id, name, createdAt, shippingAddress } = item;
                                                    return (
                                                        <tr key={id} onClick={() => handleOrderClick(item)} style={{ cursor: 'pointer' }}>
                                                            <td className="gj-col-no">{index + 1}</td>
                                                            <td>{new Date(createdAt).toLocaleDateString('tr-TR')}</td>
                                                            <td><span style={{ fontWeight: 700, color: 'var(--gj-primary)' }}>{name}</span></td>
                                                            <td>{shippingAddress?.firstName} {shippingAddress?.lastName}</td>
                                                            <td>{getOrderStatusBadge(item.displayFulfillmentStatus, item.displayFinancialStatus)}</td>
                                                            <td style={{ textAlign: 'right' }} onClick={(e) => { e.stopPropagation(); handleOrderClick(item); }}>
                                                                <Button size="micro" variant="primary">Kargo Çıkışı</Button>
                                                            </td>
                                                        </tr>
                                                    );
                                                })}
                                            </tbody>
                                        </table>
                                    </div>
                                )}
                            </div>
                        </div>
                    </Layout.Section>

                    <Layout.Section variant="oneThird">
                        <div className="gj-card">
                            <div className="gj-card-header">
                                <h3>Son Gönderiler</h3>
                                <InlineStack gap="200">
                                    <Button
                                        size="micro"
                                        onClick={() => {
                                            const form = new FormData();
                                            form.append("intent", "bulkUpdateStatus");
                                            fetcher.submit(form, { method: "POST" });
                                        }}
                                        loading={fetcher.state === 'submitting'}
                                    >
                                        Takip No Çek
                                    </Button>
                                    <Button
                                        size="micro"
                                        tone="success"
                                        onClick={() => {
                                            const form = new FormData();
                                            form.append("intent", "bulkCheckDeliveryStatus");
                                            fetcher.submit(form, { method: "POST" });
                                        }}
                                        loading={fetcher.state === 'submitting'}
                                    >
                                        Teslimat Kontrol
                                    </Button>
                                </InlineStack>
                            </div>
                            <div className="gj-card-body" style={{ padding: '0' }}>
                                <Tabs tabs={tabs} selected={selectedTab} onSelect={setSelectedTab} fitted />
                                {selectedTab === 2 && (
                                    <div style={{ padding: '16px 20px 0' }}>
                                        <InlineStack gap="300" blockAlign="end" wrap>
                                            <div style={{ minWidth: '160px' }}>
                                                <TextField
                                                    label="Başlangıç (Teslim Tarihi)"
                                                    type="date"
                                                    value={filterFrom}
                                                    onChange={setFilterFrom}
                                                    autoComplete="off"
                                                    max={filterTo || undefined}
                                                />
                                            </div>
                                            <div style={{ minWidth: '160px' }}>
                                                <TextField
                                                    label="Bitiş (Teslim Tarihi)"
                                                    type="date"
                                                    value={filterTo}
                                                    onChange={setFilterTo}
                                                    autoComplete="off"
                                                    min={filterFrom || undefined}
                                                />
                                            </div>
                                            <Button onClick={applyDateFilter} variant="primary" loading={navigation.state === 'loading'}>
                                                Filtrele
                                            </Button>
                                            {(dateFrom || dateTo) && (
                                                <Button onClick={clearDateFilter} variant="tertiary">
                                                    Temizle
                                                </Button>
                                            )}
                                            <Text as="span" tone="subdued" variant="bodySm">
                                                {filteredShipments.length} teslim edilen gönderi
                                            </Text>
                                        </InlineStack>
                                    </div>
                                )}
                                <div style={{ padding: '20px' }}>
                                    <BlockStack gap="300">
                                        {filteredShipments.map((shipment: any) => (
                                        <div key={shipment.id} className="gj-shipment-card">
                                            <div style={{ marginBottom: '8px' }}>
                                                <InlineStack align="space-between" blockAlign="center">
                                                    <Text as="p" fontWeight="bold">
                                                        {shipment.orderNumber} - <span style={{ color: 'var(--gj-text-muted)', fontWeight: 500 }}>{shipment.customerName}</span>
                                                    </Text>
                                                    <Badge tone="attention">{shipment.supplierName}</Badge>
                                                </InlineStack>
                                                <Text as="p" tone="subdued" variant="bodySm">
                                                    <span className="mok-code">{shipment.mok}</span>
                                                </Text>
                                                {shipment.trackingNumber && (
                                                    <a
                                                        href={`http://kargotakip.araskargo.com.tr/mainpage.aspx?code=${shipment.trackingNumber}`}
                                                        target="_blank"
                                                        rel="noopener noreferrer"
                                                        className="tracking-link"
                                                    >
                                                        Takip: {shipment.trackingNumber}
                                                    </a>
                                                )}
                                                {shipment.status === 'DELIVERED' && shipment.updatedAt && (
                                                    <Text as="p" tone="subdued" variant="bodySm">
                                                        Teslim Tarihi: {new Date(shipment.updatedAt).toLocaleDateString('tr-TR')}
                                                    </Text>
                                                )}
                                            </div>
                                            <div className="gj-action-btn-container" style={{ marginTop: '12px' }}>
                                                <InlineStack gap="200" align="end" wrap>
                                                    <div
                                                        onDoubleClick={() => {
                                                            setManualStatusShipment(shipment);
                                                            setManualStatus(shipment.status === 'DELIVERED' ? 'DELIVERED' : 'IN_TRANSIT');
                                                        }}
                                                        style={{ cursor: 'pointer' }}
                                                        title="Durumu elle değiştirmek için çift tıklayın"
                                                    >
                                                        {getStatusBadge(shipment.status, !!shipment.trackingNumber)}
                                                    </div>
                                                    <Tooltip content="Siparişe Git">
                                                        <RemixLink to={`/app/orders/${shipment.orderId.split('/').pop()}`}>
                                                            <Button size="micro" variant="secondary" icon={SearchIcon} />
                                                        </RemixLink>
                                                    </Tooltip>
                                                             {!shipment.trackingNumber && (
                                                    <>
                                                        <Tooltip content="Takip No Çek">
                                                            <Button
                                                                size="micro"
                                                                icon={RefreshIcon}
                                                                onClick={() => {
                                                                    const form = new FormData();
                                                                    form.append("intent", "fetchTrackingNumber");
                                                                    form.append("shipmentId", shipment.id);
                                                                    fetcher.submit(form, { method: "POST" });
                                                                }}
                                                                loading={fetcher.state === 'submitting'}
                                                            />
                                                        </Tooltip>
                                                        <Tooltip content="Manuel No Gir">
                                                            <Button
                                                                size="micro"
                                                                icon={EditIcon}
                                                                onClick={() => {
                                                                    setSelectedManualShipment(shipment);
                                                                    setManualTrackingNo("");
                                                                    setSelectedCargoCompany("Aras Kargo");
                                                                    setNotifyCustomerOnManual(true);
                                                                }}
                                                            />
                                                        </Tooltip>
                                                    </>
                                                )}
                                                <Tooltip content="Sil">
                                                    <Button
                                                        size="micro"
                                                        variant="secondary"
                                                        tone="critical"
                                                        icon={DeleteIcon}
                                                        onClick={() => {
                                                            if (confirm("Bu gönderi kaydını silmek istediğinize emin misiniz?")) {
                                                                const form = new FormData();
                                                                form.append("intent", "deleteShipment");
                                                                form.append("shipmentId", shipment.id);
                                                                fetcher.submit(form, { method: "POST" });
                                                            }
                                                        }}
                                                        loading={fetcher.state === 'submitting'}
                                                    />
                                                </Tooltip>
                                                <Tooltip content="Teslimat Sorgula & Kapat">
                                                    <Button
                                                        size="micro"
                                                        variant="primary"
                                                        tone="success"
                                                        icon={CheckIcon}
                                                        onClick={() => {
                                                            const form = new FormData();
                                                            form.append("intent", "checkDeliveryStatus");
                                                            form.append("shipmentId", shipment.id);
                                                            fetcher.submit(form, { method: "POST" });
                                                        }}
                                                        loading={fetcher.state === 'submitting'}
                                                    >
                                                        Teslimat Sorgula
                                                    </Button>
                                                </Tooltip>
                                                <Tooltip content="Barkod Yazdır">
                                                    <Button
                                                        size="micro"
                                                        icon={PrintIcon}
                                                        onClick={() => {
                                                            const form = new FormData();
                                                            form.append("intent", "getBarcode");
                                                            form.append("shipmentId", shipment.id);
                                                            fetcher.submit(form, { method: "POST" });
                                                        }}
                                                        loading={fetcher.state === 'submitting'}
                                                    />
                                                </Tooltip>
                                            </InlineStack>
                                        </div>
                                    </div>
                                    ))}
                                    {filteredShipments.length === 0 && <Text as="p" tone="subdued">Bu kategoride henüz gönderi yok.</Text>}
                                </BlockStack>
                            </div>
                        </div>
                    </div>
                </Layout.Section>
            </Layout>
        </BlockStack >

            {/* Shipment Modal */}
            {
                selectedOrder && (
                    <Modal
                        open={!!selectedOrder}
                        onClose={() => setSelectedOrder(null)}
                        title={`Sipariş Gönder: ${selectedOrder.name}`}
                        primaryAction={{
                            content: 'Kargoya Ver (Aras)',
                            onAction: handleCreateShipment,
                            loading: fetcher.state === 'submitting'
                        }}
                        secondaryActions={[
                            {
                                content: 'İptal',
                                onAction: () => setSelectedOrder(null),
                            },
                        ]}
                    >
                        <Modal.Section>
                            <BlockStack gap="400">
                                <Select
                                    label="Tedarikçi Seç"
                                    options={suppliers.map((s: any) => ({ label: s.name, value: s.id }))}
                                    value={selectedSupplierId}
                                    onChange={setSelectedSupplierId}
                                />

                                <TextField
                                    label="Paket Sayısı (Parça Adedi)"
                                    type="number"
                                    value={String(pieceCount)}
                                    onChange={(val) => setPieceCount(Math.max(1, parseInt(val) || 1))}
                                    autoComplete="off"
                                    helpText="Bu gönderi kaç parça/koli olacak?"
                                />

                                <Text as="h3" variant="headingSm">Ürünler</Text>
                                {selectedOrder.lineItems.edges.map((edge: any) => {
                                    const node = edge.node;
                                    return (
                                        <InlineStack key={node.id} align="space-between" blockAlign="center">
                                            <Checkbox
                                                label={`${node.title} (${node.sku})`}
                                                checked={selectedItems[node.id]}
                                                onChange={(checked) => setSelectedItems({ ...selectedItems, [node.id]: checked })}
                                            />
                                            {selectedItems[node.id] && (
                                                <TextField
                                                    label="Adet"
                                                    labelHidden
                                                    type="number"
                                                    value={String(selectedQuantities[node.id])}
                                                    onChange={(val) => setSelectedQuantities({ ...selectedQuantities, [node.id]: parseInt(val) })}
                                                    autoComplete="off"
                                                />
                                            )}
                                        </InlineStack>
                                    )
                                })}
                            </BlockStack>
                        </Modal.Section>
                    </Modal>
                )
            }

            {/* Manual Tracking Modal */}
            {
                selectedManualShipment && (
                    <Modal
                        open={!!selectedManualShipment}
                        onClose={() => setSelectedManualShipment(null)}
                        title={`Manuel Takip No Gir`}
                        primaryAction={{
                            content: 'Kaydet',
                            onAction: () => {
                                const form = new FormData();
                                form.append("intent", "manualUpdateTracking");
                                form.append("shipmentId", selectedManualShipment.id);
                                form.append("trackingNumber", manualTrackingNo);
                                form.append("cargoCompany", selectedCargoCompany);
                                form.append("notifyCustomer", String(notifyCustomerOnManual));
                                fetcher.submit(form, { method: "POST" });
                                setSelectedManualShipment(null);
                            },
                        }}
                        secondaryActions={[{ content: 'İptal', onAction: () => setSelectedManualShipment(null) }]}
                    >
                        <Modal.Section>
                            <BlockStack gap="400">
                                <Select
                                    label="Kargo Firması"
                                    options={CARGO_COMPANIES.map(c => ({ label: c.label, value: c.value }))}
                                    value={selectedCargoCompany}
                                    onChange={setSelectedCargoCompany}
                                />
                                <TextField
                                    label="Takip Numarası"
                                    value={manualTrackingNo}
                                    onChange={setManualTrackingNo}
                                    autoComplete="off"
                                    placeholder="Örn: 1234567890"
                                />
                                <Checkbox
                                    label="Müşteriye bildir (Kargo takip e-postası gönder)"
                                    checked={notifyCustomerOnManual}
                                    onChange={setNotifyCustomerOnManual}
                                />
                            </BlockStack>
                        </Modal.Section>
                    </Modal>
                )
            }
            {/* Manual Status Modal */}
            {
                manualStatusShipment && (
                    <Modal
                        open={!!manualStatusShipment}
                        onClose={() => setManualStatusShipment(null)}
                        title={`Manuel Durum Değiştir`}
                        primaryAction={{
                            content: 'Kaydet',
                            onAction: () => {
                                const form = new FormData();
                                form.append("intent", "manualUpdateStatus");
                                form.append("shipmentId", manualStatusShipment.id);
                                form.append("newStatus", manualStatus);
                                fetcher.submit(form, { method: "POST" });
                                setManualStatusShipment(null);
                            },
                        }}
                        secondaryActions={[{ content: 'İptal', onAction: () => setManualStatusShipment(null) }]}
                    >
                        <Modal.Section>
                            <BlockStack gap="400">
                                <Select
                                    label="Yeni Durum"
                                    options={[
                                        { label: 'Hazırlanıyor / Kargoya Verildi', value: 'SENT_TO_ARAS' },
                                        { label: 'Kargoda', value: 'IN_TRANSIT' },
                                        { label: 'Teslim Edildi', value: 'DELIVERED' },
                                    ]}
                                    value={manualStatus}
                                    onChange={setManualStatus}
                                />
                            </BlockStack>
                        </Modal.Section>
                    </Modal>
                )
            }
        </Page >
    );
}
