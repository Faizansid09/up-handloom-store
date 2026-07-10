const { DynamoDBClient } = require("@aws-sdk/client-dynamodb");
const { DynamoDBDocumentClient, PutCommand, ScanCommand } = require("@aws-sdk/lib-dynamodb");
const jwt = require('jsonwebtoken');

const client = new DynamoDBClient({});
const docClient = DynamoDBDocumentClient.from(client);
const JWT_SECRET = process.env.JWT_SECRET;

exports.handler = async (event) => {
    try {
        // 1. Check JWT token
        const authHeader = event.headers.Authorization || '';
        if (!authHeader.startsWith('Bearer ')) {
            return { statusCode: 401, headers: { 'Access-Control-Allow-Origin': '*' }, body: JSON.stringify({ error: 'Unauthorized' }) };
        }
        const token = authHeader.split(' ')[1];
        try { jwt.verify(token, JWT_SECRET); } catch (e) {
            return { statusCode: 401, headers: { 'Access-Control-Allow-Origin': '*' }, body: JSON.stringify({ error: 'Invalid token' }) };
        }

        // 2. Parse the product data
        const body = JSON.parse(event.body);
        const { name, category, originalPrice, discountedPrice, description, image } = body;
        if (!name || !category || !originalPrice) {
            return { statusCode: 400, headers: { 'Access-Control-Allow-Origin': '*' }, body: JSON.stringify({ error: 'Missing fields' }) };
        }

        // 3. Get next available ID (using the correct table name)
        const scanCmd = new ScanCommand({ TableName: "Products.handloom", ProjectionExpression: "id" });
        const scanResult = await docClient.send(scanCmd);
        const maxId = scanResult.Items.reduce((max, item) => Math.max(max, item.id || 0), 0);
        const newId = maxId + 1;

        // 4. Create product object
        const product = {
            id: newId,
            name: name.trim(),
            category,
            originalPrice: parseFloat(originalPrice),
            discountedPrice: discountedPrice ? parseFloat(discountedPrice) : null,
            description: description || '',
            image: image || 'https://placehold.co/400x300/eee/aaa?text=Handloom'
        };

        // 5. Save to DynamoDB (using the correct table name)
        await docClient.send(new PutCommand({ TableName: "Products.handloom", Item: product }));

        // 6. Return success
        return {
            statusCode: 200,
            headers: { 'Access-Control-Allow-Origin': '*' },
            body: JSON.stringify(product)
        };
    } catch (error) {
        console.error(error);
        return {
            statusCode: 500,
            headers: { 'Access-Control-Allow-Origin': '*' },
            body: JSON.stringify({ error: 'Failed to create product' })
        };
    }
};