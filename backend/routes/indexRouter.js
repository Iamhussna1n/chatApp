require("dotenv").config();
const express = require("express");
const router = express.Router();
const jwt = require("jsonwebtoken");
const User = require("../model/User.js");
const Message = require('../model/Message.js')
router.post("/login", async (req, res) => {
  console.log("request received");
  try {
    const data = await req.app.locals.db
      .collection("users")
      .findOne({ email: req.body.email });
    if (req.body.email != data.email || req.body.password != data.password) {
      res.status(401).json({ message: "wrong credentials" });
    }
    const token = jwt.sign({ email: data.email }, process.env.TOKEN_SECRET, {
      expiresIn: "1h",
    });
    res
      .status(200)
      .json({ token: token, message: "Successfully logging in..." });
  } catch (error) {
    res.sendStatus(404);
  }
});
router.post("/signup", async (req, res) => {
  try {
    const user = new User(req.body.email, req.body.password);
    const data = user.toDocument();
    const collec = await req.app.locals.db.collection("users");
    await collec.insertOne(data);
    // now making the json web token
    console.log("request received");

    res.status(200).json({ message: "successfull" });
  } catch (error) {
    res.sendStatus(401);
  }
});
router.get("/dashboard", async (req, res) => {
  try {
    console.log("endpoint hit++");
    const authHeader = req.headers["authorization"];
    const token = authHeader && authHeader.split(" ")[1];
    if (!token) res.status(401).json({ message: "incorrect token" });
    await jwt.verify(token, process.env.TOKEN_SECRET, (err, decode) => {
      console.log(token);
      if (err) {
        console.log(err);
        res.status(401).json({ message: "wrong token" });
      }
      res.status(200).json({ message: "successful authentication" });
    });
  } catch (error) {
    console.error(error);
  }
});
router.post("/messages", async(req, res) => {
  try {
    const userEmail = req.body.userEmail;
    const recepientEmail = req.body.recepientEmail;
    const collec = await req.app.locals.db.collection('userChats');
    const sent = await collec.find({
      $and: [
        {userEmail : userEmail},
        {recepientEmail : recepientEmail}
      ]
    }).toArray()
    const recieved = await collec.find({
      $and: [
        {userEmail : recepientEmail},
        {recepientEmail : userEmail}
      ]
    }).toArray()
    const data = sent.concat(recieved);
    data.sort((a, b) => new Date(a.timeStamp) - new Date(b.timeStamp));
    res.status(200).json(data)
  } catch (error) {
    console.error(error)
  }
});
router.post('/sendMessage', async (req,res)=>{
  try {
    const collec = await req.app.locals.db.collection('userChats')
    const message = new Message(req.body.userEmail, req.body.recepientEmail, req.body.message, new Date())
    const data = message.toDocument()
    await collec.insertOne(data)
    res.status(200).json({message : "message sent successfully"})
  } catch (error) {
    console.log(error)
  }
})
module.exports = router;
