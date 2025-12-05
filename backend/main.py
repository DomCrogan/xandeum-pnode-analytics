import asyncio
import time
from typing import Optional
from datetime import datetime
from contextlib import asynccontextmanager

import httpx
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel


# Config below

# Known public pNodes with pRPC exposed
PUBLIC_PNODES = [
    "173.212.203.145",
    "173.212.220.65",
    "161.97.97.41",
    "192.190.136.36",
    "192.190.136.38",
    "207.244.255.1",
]

PRPC_PORT = 6000
CACHE_TTL = 60  # Cache results for 60 seconds

# In-memory cache
cache = {
    "network_data": None,
    "timestamp": 0,
}

# Data models

class PodStats(BaseModel):
    address: str
    version: Optional[str] = None
    status: str = "offline"
    cpu_percent: Optional[float] = None
    ram_used: Optional[int] = None
    ram_total: Optional[int] = None
    uptime: Optional[int] = None
    packets_received: Optional[int] = None
    packets_sent: Optional[int] = None
    active_streams: Optional[int] = None
    total_bytes: Optional[int] = None
    total_pages: Optional[int] = None
    file_size: Optional[int] = None
    last_seen: Optional[str] = None
    last_seen_timestamp: Optional[int] = None


class NetworkSummary(BaseModel):
    total_pods: int
    online_pods: int
    offline_pods: int
    total_storage_bytes: int
    total_pages: int
    avg_cpu_percent: float
    avg_uptime_hours: float
    last_updated: str


class FullNetworkData(BaseModel):
    summary: NetworkSummary
    pods: list[PodStats]


# pRPC communication

async def call_prpc(host: str, method: str, timeout: float = 5.0) -> Optional[dict]:
    url = f"http://{host}:{PRPC_PORT}/rpc"
    payload = {
        "jsonrpc": "2.0",
        "method": method,
        "id": 1
    }
    
    try:
        async with httpx.AsyncClient(timeout=timeout) as client:
            response = await client.post(
                url,
                json=payload,
                headers={"Content-Type": "application/json"}
            )
            if response.status_code == 200:
                data = response.json()
                if "result" in data:
                    return data["result"]
    except httpx.TimeoutException:
        pass  # Node didn't respond in time
    except httpx.ConnectError:
        pass  # Node is unreachable
    except Exception as e:
        print(f"Error calling {host}: {e}")
    
    return None


async def discover_all_pods() -> dict[str, dict]:
    all_pods = {}
    
    # Try each public pNode to get the network view
    for host in PUBLIC_PNODES:
        result = await call_prpc(host, "get-pods")
        if result and "pods" in result:
            for pod in result["pods"]:
                # Extract IP from address (format: "IP:PORT")
                addr = pod.get("address", "").split(":")[0]
                if addr and addr not in all_pods:
                    all_pods[addr] = {
                        "address": addr,
                        "version": pod.get("version"),
                        "last_seen": pod.get("last_seen"),
                        "last_seen_timestamp": pod.get("last_seen_timestamp"),
                    }
    
    for host in PUBLIC_PNODES:
        if host not in all_pods:
            all_pods[host] = {"address": host}
    
    return all_pods


async def get_pod_stats(host: str) -> PodStats:
    stats = PodStats(address=host)
    
    version_result = await call_prpc(host, "get-version", timeout=3.0)
    if version_result:
        stats.version = version_result.get("version")
        stats.status = "online"
    
    # Try to get detailed stats
    stats_result = await call_prpc(host, "get-stats", timeout=3.0)
    if stats_result:
        stats.status = "online"
        
        # Parse metadata 
        metadata = stats_result.get("metadata", {})
        stats.total_bytes = metadata.get("total_bytes")
        stats.total_pages = metadata.get("total_pages")
        
        # Parse stats 
        node_stats = stats_result.get("stats", {})
        stats.cpu_percent = node_stats.get("cpu_percent")
        stats.ram_used = node_stats.get("ram_used")
        stats.ram_total = node_stats.get("ram_total")
        stats.uptime = node_stats.get("uptime")
        stats.packets_received = node_stats.get("packets_received")
        stats.packets_sent = node_stats.get("packets_sent")
        stats.active_streams = node_stats.get("active_streams")
        
        stats.file_size = stats_result.get("file_size")
    
    return stats


async def fetch_all_network_data() -> FullNetworkData:
    discovered_pods = await discover_all_pods()
    print(f"Discovered {len(discovered_pods)} pods")
    
    tasks = [get_pod_stats(addr) for addr in discovered_pods.keys()]
    all_stats = await asyncio.gather(*tasks)
    
    for stat in all_stats:
        if stat.address in discovered_pods:
            pod_info = discovered_pods[stat.address]
            stat.last_seen = pod_info.get("last_seen")
            stat.last_seen_timestamp = pod_info.get("last_seen_timestamp")
    
    all_stats.sort(key=lambda p: (
        0 if p.status == "online" else 1,
        -(p.uptime or 0)
    ))
    
    online_pods = [p for p in all_stats if p.status == "online"]
    offline_pods = [p for p in all_stats if p.status == "offline"]
    
    total_storage = sum(p.total_bytes or 0 for p in online_pods)
    total_pages = sum(p.total_pages or 0 for p in online_pods)
    
    cpu_values = [p.cpu_percent for p in online_pods if p.cpu_percent is not None]
    avg_cpu = sum(cpu_values) / len(cpu_values) if cpu_values else 0
    
    uptime_values = [p.uptime for p in online_pods if p.uptime is not None]
    avg_uptime_hours = (sum(uptime_values) / len(uptime_values) / 3600) if uptime_values else 0
    
    summary = NetworkSummary(
        total_pods=len(all_stats),
        online_pods=len(online_pods),
        offline_pods=len(offline_pods),
        total_storage_bytes=total_storage,
        total_pages=total_pages,
        avg_cpu_percent=round(avg_cpu, 2),
        avg_uptime_hours=round(avg_uptime_hours, 2),
        last_updated=datetime.utcnow().isoformat() + "Z"
    )
    
    return FullNetworkData(summary=summary, pods=all_stats)

# FastAPI stuffs

@asynccontextmanager
async def lifespan(app: FastAPI):
    """Application startup and shutdown events."""
    print("🚀 Starting Xandeum pNode Analytics API...")
    print(f"📡 Monitoring {len(PUBLIC_PNODES)} public pNodes")
    yield
    print("👋 Shutting down...")


app = FastAPI(
    title="Xandeum pNode Analytics",
    description="Real-time analytics platform for the Xandeum pNode network",
    version="1.0.0",
    lifespan=lifespan
)

# Enable CORS for frontend
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],  
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/")
async def root():
    return {
        "name": "Xandeum pNode Analytics API",
        "version": "1.0.0",
        "description": "Real-time analytics for the Xandeum pNode network",
        "endpoints": {
            "/api/network": "Full network data with summary and all pods",
            "/api/pods": "List of all pods with stats",
            "/api/pod/{address}": "Stats for a specific pod",
            "/api/health": "Health check",
        },
        "docs": "/docs",
    }


@app.get("/api/network", response_model=FullNetworkData)
async def get_network_data():
    current_time = time.time()
    
    # Return cached data if fresh
    if (cache["network_data"] is not None and 
        current_time - cache["timestamp"] < CACHE_TTL):
        return cache["network_data"]
    
    # Fetch fresh data
    result = await fetch_all_network_data()
    
    # Update cache
    cache["network_data"] = result
    cache["timestamp"] = current_time
    
    return result


@app.get("/api/pods", response_model=list[PodStats])
async def list_pods():
    network_data = await get_network_data()
    return network_data.pods


@app.get("/api/pod/{address}", response_model=PodStats)
async def get_single_pod(address: str):
    return await get_pod_stats(address)


@app.get("/api/health")
async def health_check():
    return {
        "status": "healthy",
        "timestamp": datetime.utcnow().isoformat(),
        "cache_age_seconds": time.time() - cache["timestamp"] if cache["timestamp"] else None,
    }

# Run server

if __name__ == "__main__":
    import uvicorn
    print("\n" + "="*50)
    print("  Xandeum pNode Analytics Backend")
    print("="*50)
    print("\nStarting server at http://localhost:8000")
    print("API docs available at http://localhost:8000/docs")
    print("\nPress Ctrl+C to stop\n")
    uvicorn.run(app, host="0.0.0.0", port=8000)