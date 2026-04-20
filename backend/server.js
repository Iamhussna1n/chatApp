require('dotenv').config()
const express = require('express')
const app = express()
const cors = require('cors')
const indexRouter = require('./routes/indexRouter')
const connectDB = require('./model/conn.js')
app.use(cors())
app.use(express.json())
app.use(express.urlencoded({extended : true}))
app.use('/', indexRouter)


connectDB().then((db)=>{
    app.locals.db = db;
    app.listen(process.env.PORT || 3000, ()=>{
        console.log("Listening to port 3000")
    })
}).catch((error)=>{
    console.error(error)
})

