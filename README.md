# ResQNet | Real-Time Disaster Monitoring Dashboard

<p align="center">
  <strong>AIoT-Based Fault-Tolerant Network for Disaster Survivor Detection and Rescue</strong>
</p>

<p align="center">
  A real-time web monitoring interface for a distributed ESP32-based disaster-response prototype.
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Platform-Web%20Dashboard-blue" />
  <img src="https://img.shields.io/badge/Backend-Node.js-green" />
  <img src="https://img.shields.io/badge/Communication-MQTT-orange" />
  <img src="https://img.shields.io/badge/Status-Prototype-yellow" />
</p>

---

## Overview

**ResQNet** is an AIoT-based disaster-response prototype designed to monitor activity across multiple zones of a collapsed-building model.

This repository contains the **web dashboard and backend** responsible for receiving sensor data, processing live updates, displaying monitoring information, and supporting rescue inspection prioritization.

The dashboard connects to an MQTT broker and presents incoming information through a real-time web interface.

## Key Features

- **Live Monitoring:** Displays incoming sensor information from distributed ESP32 nodes.
- **Node Status:** Monitors the availability and activity of individual sensor nodes.
- **Rescue Prioritization:** Displays the node with the highest calculated activity score.
- **Building Simulation:** Provides a visual representation of monitored building zones.
- **Emergency Monitoring:** Displays emergency state and priority information.
- **Interactive Interface:** Includes navigation and project information sections.
- **Data Recording:** Supports CSV-based recording of monitoring sessions.
- **MQTT Integration:** Receives live sensor data through an MQTT broker.
- **Real-Time Updates:** Uses Socket.IO to communicate updates between the backend and browser.

## System Architecture

The dashboard is part of a larger three-node IoT system.

```mermaid
flowchart TD
    A[ESP32 Node 1] -->|ESP-NOW| D[ESP32 Node 3 Gateway]
    B[ESP32 Node 2] -->|ESP-NOW| D
    C[ESP32 Node 3 Sensors] --> D
    D -->|MQTT over Wi-Fi| E[EMQX MQTT Broker]
    E -->|MQTT Subscription| F[Node.js Backend]
    F -->|Socket.IO| G[Web Dashboard]
    G --> H[Live Monitoring]
    G --> I[Rescue Priority]
    G --> J[CSV Session Recording]
```

### Data Flow

1. Node 1 and Node 2 collect sensor readings and transmit them to Node 3 using ESP-NOW.
2. Node 3 collects local sensor readings and consolidates the node information.
3. Node 3 publishes the data to the EMQX MQTT broker.
4. The Node.js backend subscribes to the live MQTT topic.
5. Socket.IO distributes updates to the browser.
6. The dashboard presents live monitoring and prioritization information.

## Technology Stack

| Category | Technologies |
|---|---|
| Frontend | HTML, CSS, JavaScript |
| Backend | Node.js, Express.js |
| Real-time communication | Socket.IO |
| Messaging | MQTT, MQTT.js |
| MQTT Broker | EMQX |
| Data visualization | Chart.js |
| Development tools | Visual Studio Code, Git, GitHub |

## Dashboard Components

| Component | Purpose |
|---|---|
| Main Dashboard | Live monitoring of sensor nodes |
| Building Simulation | Visual representation of monitored zones |
| About Section | Project information and system explanation |
| Activity Calculator | Activity score-related interface |
| Navigation | Movement between dashboard sections |
| Access Interface | Frontend login/access interface |

**Note:** The access interface is a frontend feature and should not be considered production-grade authentication unless server-side authentication is implemented.

## Project Structure

```text
ResQNet-IOT-Project/
│
├── public/
│   ├── index.html
│   ├── style.css
│   ├── script.js
│   │
│   └── js/
│       ├── about-calculator.js
│       ├── auth.js
│       ├── building-sim.js
│       └── navigation.js
│
├── data/
│   └── sessions/
│
├── server.js
├── package.json
├── package-lock.json
├── .gitignore
└── README.md
```

## Getting Started

### Prerequisites

Install the following:

- Node.js
- npm
- An EMQX MQTT broker account or accessible MQTT broker
- Visual Studio Code (recommended)

### 1. Clone the repository

```bash
git clone https://github.com/shrujanakulkarni/ResQNet-IOT-Project.git
```

### 2. Enter the project directory

```bash
cd ResQNet-IOT-Project
```

### 3. Install dependencies

```bash
npm install
```

### 4. Configure environment variables

Create a `.env` file in the project root.

Add your own MQTT configuration:

```env
MQTT_HOST=your_mqtt_broker_host
MQTT_PORT=8883
MQTT_USERNAME=your_mqtt_username
MQTT_PASSWORD=your_mqtt_password
MQTT_TOPIC=resqnet/live
MQTT_CONTROL_TOPIC=resqnet/control
```

**Security:** Never commit your actual `.env` file, passwords, certificates, or private keys to GitHub.

### 5. Start the backend

```bash
node server.js
```

### 6. Open the dashboard

Visit:

```text
http://localhost:3000
```

The dashboard requires a reachable MQTT broker and incoming sensor messages for live hardware monitoring.

## Communication Protocol

ResQNet uses two communication mechanisms:

- **ESP-NOW:** Wireless communication between ESP32 sensor nodes.
- **MQTT:** Messaging between the Node 3 gateway and the dashboard backend through EMQX.

The dashboard backend subscribes to the live topic:

```text
resqnet/live
```

The control topic is:

```text
resqnet/control
```

## Activity Scoring and Rescue Prioritization

The wider ResQNet prototype uses sensor activity information to calculate a node-level activity score.

The dashboard presents these scores to help identify which monitored zone should receive rescue-team inspection priority
