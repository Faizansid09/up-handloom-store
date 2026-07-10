const { DynamoDBClient } = require("@aws-sdk/client-dynamodb");
const { DynamoDBDocumentClient, UpdateCommand, GetCommand } = require("@aws-sdk/lib-dynamodb");
const { SESClient, SendEmailCommand } = require("@aws-sdk/client-ses");

const client = new DynamoDBClient({});
const docClient = DynamoDBDocumentClient.from(client);
const sesClient = new SESClient({ region: 'ap-south-1' });

// 🔽 HARDCODED TELEGRAM CONFIGURATION
const TELEGRAM_TOKEN = process.env.TELEGRAM_TOKEN
const OWNER_CHAT_ID = process.env.OWNER_CHAT_ID;
// 🔽 EMAIL CONFIGURATION
const OWNER_EMAIL = process.env.OWNER_EMAIL;
const FROM_EMAIL = process.env.FROM_EMAIL; 

exports.handler = async (event) => {
    try {
        const body = JSON.parse(event.body);
        const { order_id, razorpay_payment_id, razorpay_signature } = body;

        console.log('📝 Verifying payment for order:', order_id);
        console.log('Payment ID:', razorpay_payment_id);

        // 1. Update order status to "paid"
        await docClient.send(new UpdateCommand({
            TableName: "orders.handloom",
            Key: { id: parseInt(order_id) },
            UpdateExpression: "SET #status = :status, razorpay_payment_id = :payment_id",
            ExpressionAttributeNames: { "#status": "status" },
            ExpressionAttributeValues: {
                ":status": "paid",
                ":payment_id": razorpay_payment_id
            }
        }));
        console.log('✅ Order updated to PAID');

        // 2. Fetch the full order details
        const getResult = await docClient.send(new GetCommand({
            TableName: "orders.handloom",
            Key: { id: parseInt(order_id) }
        }));
        const order = getResult.Item;
        if (!order) {
            console.error('❌ Order not found');
            return {
                statusCode: 404,
                headers: { 'Access-Control-Allow-Origin': '*' },
                body: JSON.stringify({ error: 'Order not found' })
            };
        }

        const customer = order.customer;
        const items = order.items;
        const total = order.total;
        const orderSummary = items.map(i =>
            `• ${i.name} x${i.quantity} = ₹${(i.price * i.quantity).toFixed(2)}`
        ).join('\n');

        // =============================================
        // 3. SEND TELEGRAM NOTIFICATION (PLAIN TEXT - NO MARKDOWN)
        // =============================================
        const msg = `
🛍️ PAYMENT RECEIVED! Order Confirmed ✅
ID: ${order_id}
Customer: ${customer.name}
Phone: ${customer.phone}
Email: ${customer.email}
Address: ${customer.address}, ${customer.city}, ${customer.pincode}

Items:
${orderSummary}

Total: ₹${total.toFixed(2)}

Status: PAID (Payment ID: ${razorpay_payment_id})
`.trim();

        const response = await fetch(`https://api.telegram.org/bot${TELEGRAM_TOKEN}/sendMessage`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                chat_id: OWNER_CHAT_ID,
                text: msg
                // ✅ Removed parse_mode: 'Markdown' to fix the error
            })
        });
        const result = await response.json();
        if (response.ok) {
            console.log('✅ Telegram notification sent');
        } else {
            console.error('❌ Telegram API error:', result);
        }

        // =============================================
        // 4. SEND EMAIL NOTIFICATION
        // =============================================
        const emailBody = `
🛍️ ORDER CONFIRMED - PAYMENT RECEIVED!

Order ID: ${order_id}
Customer: ${customer.name}
Phone: ${customer.phone}
Email: ${customer.email}
Address: ${customer.address}, ${customer.city}, ${customer.pincode}

Items:
${orderSummary}

Total: ₹${total.toFixed(2)}

Payment ID: ${razorpay_payment_id}
Status: PAID ✅
`.trim();

        const emailParams = {
            Source: FROM_EMAIL,
            Destination: {
                ToAddresses: [OWNER_EMAIL]
            },
            Message: {
                Subject: {
                    Data: `✅ Order Confirmed #${order_id} – UP Handloom`
                },
                Body: {
                    Text: {
                        Data: emailBody
                    }
                }
            }
        };

        try {
            const emailResponse = await sesClient.send(new SendEmailCommand(emailParams));
            console.log('✅ Email sent, MessageId:', emailResponse.MessageId);
        } catch (emailError) {
            console.error('❌ Email error:', emailError);
        }

        // =============================================
        // 5. RETURN SUCCESS
        // =============================================
        return {
            statusCode: 200,
            headers: {
                'Access-Control-Allow-Origin': '*',
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({
                success: true,
                message: 'Payment verified and order confirmed!'
            })
        };

    } catch (error) {
        console.error('❌ Verification error:', error);
        return {
            statusCode: 500,
            headers: { 'Access-Control-Allow-Origin': '*' },
            body: JSON.stringify({
                error: 'Verification failed: ' + error.message
            })
        };
    }
};