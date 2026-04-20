class User {
    constructor(e, p) {
        this.email = e;
        this.password = p;
    }
    toDocument(){
        return {
            email : this.email,
            password : this.password
        }
    }
}
module.exports = User;