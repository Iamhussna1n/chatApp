import { useState } from "react";
import { useNavigate } from "react-router-dom";
function Login() {
    const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  async function handleSubmit(e : React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    try {
        const response = await fetch('http://localhost:3000/login', {
            method : "POST",
            headers : {'content-type' : 'application/json'},
            body : JSON.stringify({
                email : email,
                password : password
            })
        })
        if(response.ok){
            const data = await response.json()
            localStorage.setItem("token", data.token)
            localStorage.setItem("userEmail", email)
            console.log("token :", data.token)
            navigate('/dashboard')
        }
        else{
            alert("wrong email or password, try loggin in again")
        }
    } catch (error) {
        console.log(error)
    }
  }
  return (
    <form onSubmit={handleSubmit}>
      <label htmlFor="email">Enter your email: </label>
      <input
        type="text"
        id="email"
        value={email}
        onChange={(e) => setEmail(e.target.value)}
      />
      <label htmlFor="password">Enter the password: </label>
      <input
        type="password"
        id="password"
        value={password}
        onChange={(e) => setPassword(e.target.value)}
      />
      <input type="submit" value="Login" />
    </form>
  );
}
export default Login;
