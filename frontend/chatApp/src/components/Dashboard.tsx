import { useNavigate } from "react-router-dom";
import { useState, useEffect } from "react";
function Dashboard() {
  const [recepient, setRecepient] = useState("");
  const [messages, setMessages] = useState([]);
  const [message, setMessage] = useState("");
  const [send, setSend] = useState(false);
  const navigate = useNavigate();

  const userEmail = localStorage.getItem("userEmail");
  async function handleClick() {
    if (!recepient) {
      alert("enter the recepient email");
      return;
    }

    try {
      const response = await fetch("http://localhost:3000/messages", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          userEmail: userEmail,
          recepientEmail: recepient,
        }),
      });
      if (response.ok) {
        const data = await response.json();
        setMessages(data);
      }
    } catch (error) {
      console.log(error);
    }
  }
  useEffect(() => {
    if (!recepient) return; 

    const interval = setInterval(() => {
      handleClick();
    }, 2000);

    return () => clearInterval(interval); 
  }, [recepient]);

  useEffect(() => {
    const fetchData = async () => {
      try {
        const token = localStorage.getItem("token");
        const response = await fetch("http://localhost:3000/dashboard", {
          method: "GET",
          headers: {
            authorization: `Bearer ${token}`,
            "content-type": "application/json",
          },
        });
        if (response.ok) {
          console.log("user is totally authorized he can stay");
        } else {
          navigate("/login");
        }
      } catch (error) {
        console.log("error");
      }
    };
    fetchData();
  }, []);

  useEffect(() => {
    const sendMessage = async () => {
      try {
        const response = await fetch("http://localhost:3000/sendMessage", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            userEmail: userEmail,
            recepientEmail: recepient,
            message: message,
          }),
        });
        if (response.ok) {
          console.log("message sent successfully");
        }
      } catch (error) {
        console.error(error);
      }
    };
    sendMessage();
  }, [send]);

  return (
    <>
      <h1>Hello Welcome to Your ChatApp</h1>
      <label htmlFor="recepient">Enter the Recepient Email: </label>
      <input
        type="text"
        id="recepient"
        value={recepient}
        onChange={(e) => setRecepient(e.target.value)}
      />
      <button onClick={handleClick}>Enter</button>
      <br />
      {messages
        ? messages.map((msg: any) => {
            return (
              <div>
                {msg.userEmail} : {msg.message}
              </div>
            );
          })
        : null}
      <br />
      <label htmlFor="entermsg">Enter the message: </label>
      <input
        type="text"
        id="entermsg"
        value={message}
        onChange={(e) => setMessage(e.target.value)}
      />
      <button onClick={() => setSend(!send)}>Send</button>
    </>
  );
}
export default Dashboard;
