import osc from "osc";
import { WebSocketServer } from "ws";

// --- UDP OSC from TouchDesigner ---
const udpPort = new osc.UDPPort({
  localAddress: "127.0.0.1",
  localPort: 10000, // matches your TD OSC Out Port
  metadata: true
});

udpPort.on("ready", () => {
  console.log("✅ UDP OSC listening on 127.0.0.1:10000");
});

udpPort.on("message", (msg) => {
  console.log("OSC ← TD:", msg.address, msg.args.map(a => a.value));
});

udpPort.open();

// --- WebSocket server for browser ---
const wss = new WebSocketServer({ port: 8081 });
console.log("✅ WebSocket server on ws://localhost:8081");

// --- Convert OSC to JSON and send to browser ---
wss.on("connection", (socket) => {
  console.log("Browser connected to WS");

  // Listen for OSC messages and convert to JSON
  udpPort.on("message", (msg) => {
    const jsonMessage = {
      address: msg.address,
      args: msg.args.map(arg => ({
        type: arg.type,
        value: arg.value
      }))
    };
    
    // Send as JSON string
    socket.send(JSON.stringify(jsonMessage));
  });
});