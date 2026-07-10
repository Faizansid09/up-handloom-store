const { DynamoDBClient } = require("@aws-sdk/client-dynamodb");
const { DynamoDBDocumentClient, PutCommand } = require("@aws-sdk/lib-dynamodb");
const Razorpay = require('razorpay');

const client = new DynamoDBClient({});
const docClient = DynamoDBDocumentClient.from(client);

const RAZORPAY_KEY_ID = process.env.RAZORPAY_KEY_ID;
const RAZORPAY_SECRET = process.env.RAZORPAY_SECRET;

const razorpay = new Razorpay({
    key_id: RAZORPAY_KEY_ID,
    key_secret: RAZORPAY_SECRET
});

exports.handler = async (event) => {
    try {
        const body = JSON.parse(event.body);
        const { customer, items, total } = body;
        if (!customer || !items || !total) {
            return {
                statusCode: 400,
                headers: { 'Access-Control-Allow-Origin': '*' },
                body: JSON.stringify({ error: 'Missing order data' })
            };
        }

        // Create Razorpay order
        const razorpayOrder = await razorpay.orders.create({
            amount: total * 100,
            currency: 'INR',
            receipt: `order_${Date.now()}`
        });

        const orderId = Date.now();
        const order = {
            id: orderId,
            customer: customer,
            items: items,
            total: total,
            razorpay_order_id: razorpayOrder.id,
            status: 'pending',
            createdAt: new Date().toISOString()
        };

        await docClient.send(new PutCommand({
            TableName: "orders.handloom",
            Item: order
        }));

        return {
            statusCode: 200,
            headers: { 'Access-Control-Allow-Origin': '*' },
            body: JSON.stringify({
                success: true,
                orderId: orderId,
                razorpay_order_id: razorpayOrder.id,
                razorpay_key_id: RAZORPAY_KEY_ID
            })
        };

    } catch (error) {
        console.error('Order creation failed:', error);
        return {
            statusCode: 500,
            headers: { 'Access-Control-Allow-Origin': '*' },
            body: JSON.stringify({ error: 'Order creation failed: ' + error.message })
        };
    }
};