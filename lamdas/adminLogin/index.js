const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { DynamoDBClient } = require("@aws-sdk/client-dynamodb");
const { DynamoDBDocumentClient, GetCommand } = require("@aws-sdk/lib-dynamodb");

const client = new DynamoDBClient({});
const docClient = DynamoDBDocumentClient.from(client);
const JWT_SECRET = process.env.JWT_SECRET || 'mySuperSecretKey111';

// Fallback hash for 'admin123' – used if DynamoDB is empty
const DEFAULT_HASH = '$2a$12$V6U73M0BFUVVhiqExBkTxeVpBllT8VXLtWuP7L7a7G45ljL0TMdxK';

exports.handler = async (event) => {
    try {
        const body = JSON.parse(event.body);
        const { password } = body;
        if (!password) {
            return {
                statusCode: 400,
                headers: { 'Access-Control-Allow-Origin': '*' },
                body: JSON.stringify({ error: 'Password required' })
            };
        }

        // 1. Try to get the hash from DynamoDB
        let ADMIN_HASH = DEFAULT_HASH;
        try {
            const result = await docClient.send(new GetCommand({
                TableName: "Settings",
                Key: { key: "admin_password_hash" }
            }));
            if (result.Item && result.Item.value) {
                ADMIN_HASH = result.Item.value;
                console.log('✅ Using hash from DynamoDB');
            } else {
                console.log('⚠️ No hash in DB, using default');
            }
        } catch (dbError) {
            console.error('❌ DB read error:', dbError);
        }

        // 2. Verify the password
        const isValid = bcrypt.compareSync(password, ADMIN_HASH);
        if (!isValid) {
            return {
                statusCode: 401,
                headers: { 'Access-Control-Allow-Origin': '*' },
                body: JSON.stringify({ error: 'Wrong password' })
            };
        }

        // 3. Generate JWT
        const token = jwt.sign({ role: 'admin' }, JWT_SECRET, { expiresIn: '1d' });
        return {
            statusCode: 200,
            headers: { 'Access-Control-Allow-Origin': '*' },
            body: JSON.stringify({ success: true, token })
        };

    } catch (error) {
        console.error(error);
        return {
            statusCode: 500,
            headers: { 'Access-Control-Allow-Origin': '*' },
            body: JSON.stringify({ error: 'Login failed' })
        };
    }
};