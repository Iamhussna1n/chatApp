import { useState } from "react";
import { useNavigate } from "react-router-dom";
function Signup() {
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  async function handleSubmit(e : React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    try {
      const response : any= await fetch("http://localhost:3000/signup", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          email: email,
          password: password,
        }),
      });
      console.log("the response :", response)
      if (response.ok) {
        alert("successfull login")
        navigate('/login');
      }
      else{
        alert("Error while signing in due to some backend issues")
      }
    } catch (error: any) {
      console.log(error);
    }
  }
  return (
    <>
      <form onSubmit={handleSubmit}>
        <label htmlFor="email">Enter your email: </label>
        <input
          type="text"
          id="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          name="email"
        />
        <label htmlFor="password">Enter the password: </label>
        <input
          type="password"
          id="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          name="password"
        />
        <input type="submit" value="Signup" />
      </form>
    </>
  );
}
export default Signup;
