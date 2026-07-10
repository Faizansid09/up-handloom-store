const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { DynamoDBClient } = require("@aws-sdk/client-dynamodb");
const { DynamoDBDocumentClient, GetCommand, PutCommand } = require("@aws-sdk/lib-dynamodb");

const client = new DynamoDBClient({});
const docClient = DynamoDBDocumentClient.from(client);
const JWT_SECRET = process.env.JWT_SECRET || 'mySuperSecretKey111';
const DEFAULT_HASH = '$2a$12$V6U73M0BFUVVhiqExBkTxeVpBllT8VXLtWuP7L7a7G45ljL0TMdxK';

exports.handler = async (event) => {
    try {
        // 1. Verify JWT token
        const headers = event.headers || {};
        const authHeader = headers.Authorization || '';
        if (!authHeader.startsWith('Bearer ')) {
            return { statusCode: 401, headers: { 'Access-Control-Allow-Origin': '*' }, body: JSON.stringify({ error: 'Unauthorized' }) };
        }
        const token = authHeader.split(' ')[1];
        try {
            const decoded = jwt.verify(token, JWT_SECRET);
            if (decoded.role !== 'admin') {
                return { statusCode: 403, headers: { 'Access-Control-Allow-Origin': '*' }, body: JSON.stringify({ error: 'Forbidden' }) };
            }
        } catch (e) {
            return { statusCode: 401, headers: { 'Access-Control-Allow-Origin': '*' }, body: JSON.stringify({ error: 'Invalid token' }) };
        }

        // 2. Parse request
        const body = JSON.parse(event.body);
        const { currentPassword, newPassword } = body;
        if (!currentPassword || !newPassword) {
            return { statusCode: 400, headers: { 'Access-Control-Allow-Origin': '*' }, body: JSON.stringify({ error: 'Missing passwords' }) };
        }
        if (newPassword.length < 4) {
            return { statusCode: 400, headers: { 'Access-Control-Allow-Origin': '*' }, body: JSON.stringify({ error: 'Min 4 characters' }) };
        }

        // 3. Get current hash from DynamoDB
        let ADMIN_HASH = DEFAULT_HASH;
        try {
            const result = await docClient.send(new GetCommand({
                TableName: "Settings",
                Key: { key: "admin_password_hash" }
            }));
            if (result.Item && result.Item.value) {
                ADMIN_HASH = result.Item.value;
            }
        } catch (dbError) {
            console.error('DB read error:', dbError);
        }

        // 4. Verify current password
        if (!bcrypt.compareSync(currentPassword, ADMIN_HASH)) {
            return { statusCode: 401, headers: { 'Access-Control-Allow-Origin': '*' }, body: JSON.stringify({ error: 'Current password is wrong' }) };
        }

        // 5. Hash new password and save to DynamoDB
        const newHash = bcrypt.hashSync(newPassword, 10);
        await docClient.send(new PutCommand({
            TableName: "Settings",
            Item: { key: "admin_password_hash", value: newHash }
        }));

        return {
            statusCode: 200,
            headers: { 'Access-Control-Allow-Origin': '*' },
            body: JSON.stringify({ success: true, message: 'Password updated!' })
        };

    } catch (error) {
        console.error(error);
        return {
            statusCode: 500,
            headers: { 'Access-Control-Allow-Origin': '*' },
            body: JSON.stringify({ error: 'Failed: ' + error.message })
        };
    }
};