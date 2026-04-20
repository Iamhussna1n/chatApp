class Message {
    constructor(s, r, m, t) {
        this.userEmail = s;
        this.recepientEmail = r;
        this.message = m;
        this.timeStamp = t;
    }
    toDocument(){
        return {
            'userEmail' : this.userEmail,
            'recepientEmail' : this.recepientEmail,
            'message' : this.message,
            'timeStamp' : this.timeStamp
        }
    }
}
module.exports = Message;