require("dotenv").config();
const express = require("express");
const bcrypt = require("bcryptjs");
const { Resend } = require('resend');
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
    if (req.body.email != data.email || !bcrypt.compare(req.body.password, data.password)) {
      res.status(400).json({ message: "wrong credentials" });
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
    // now i will be creating the hash and storing the hash in the database
    const hash = await bcrypt.hash(req.body.password, 10);
    const user = new User(req.body.email, hash);
    const data = user.toDocument();
    const collec = await req.app.locals.db.collection("users");
    await collec.insertOne(data);
    // now making the json web token
    console.log("sign up request received");

    res.status(200).json({ message: "successfull" });
  } catch (error) {
    console.log(error)
    res.sendStatus(400);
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
router.post("/messages", async (req, res) => {
  try {
    const userEmail = req.body.userEmail;
    const recepientEmail = req.body.recepientEmail;
    const collec = await req.app.locals.db.collection('userChats');
    const sent = await collec.find({
      $and: [
        { userEmail: userEmail },
        { recepientEmail: recepientEmail }
      ]
    }).toArray()
    const recieved = await collec.find({
      $and: [
        { userEmail: recepientEmail },
        { recepientEmail: userEmail }
      ]
    }).toArray()
    const data = sent.concat(recieved);
    data.sort((a, b) => new Date(a.timeStamp) - new Date(b.timeStamp));
    res.status(200).json(data)
  } catch (error) {
    console.error(error)
  }
});
router.post('/sendMessage', async (req, res) => {
  try {
    const collec = await req.app.locals.db.collection('userChats')
    const message = new Message(req.body.userEmail, req.body.recepientEmail, req.body.message, new Date())
    const data = message.toDocument()
    await collec.insertOne(data)
    res.status(200).json({ message: "message sent successfully" })
  } catch (error) {
    console.log(error)
  }
})

router.get('/', async (req, res) => {
  try {
    console.log("successfully got the get request")
    res.status(200).json({ message: "ok" })
  } catch (error) {
    res.status(400).json({ message: "request failed" });
  }
})

router.post('/sendEmail', async (req, res) => {
  try {
    const recepient = req.body.recepient;
    console.log(recepient)
    console.log(req.body.sender)
    console.log(req.body.context)
    if (recepient) {
      const resend = new Resend(process.env.RESEND_API_KEY);
      const { data, error } = await resend.emails.send({
        from: 'Hassnain <ourchatapp@hassnainsaleem.me>',
        to: [recepient],
        subject: `Email from ${req.body.sender}`,
        html: `<strong>${req.body.context}</strong>`,
      })
      if (error) {
        res.status(400).json({ message: "email failed" })
        return;
      }
      res.status(200).json({ message: "email sent successfully" })
      console.log({ data });
    }

  } catch (error) {
    console.error(error)
    res.status(400).json({ message: "email failed" })
  }
})
module.exports = router;
