require('dotenv').config()
const {MongoClient} = require('mongodb');
const client = new MongoClient(process.env.DATABASE_URL)

async function connectDB(){
    try {
        await client.connect();
        console.log("database connection establied successfully..");
        const db = client.db("chatAppUsers")
        return db;
    }catch (error) {
        console.error(error)
    }
} 
module.exports = connectDB; 