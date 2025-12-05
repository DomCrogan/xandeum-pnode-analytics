"""
Xandeum pNode Analytics Platform - Backend API
Production-ready FastAPI server that queries pRPC endpoints
"""

import asyncio
import time
from typing import Optional
from datetime import datetime
from contextlib import asynccontextmanager
import os

import httpx
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

# ============================================================
# CONFIGURATION
# ============================================================

PUBLIC_PNODES = [
    "173.212.203.145",
    "173.212.220.65",
    "161.97.97.41",
    "192.190.136.36",
    "192.190.136.38",
    "207.244.255.1",
    "192.190.136.29",
    "173.249.59.66",
    "173.249.54.191",
]

PRPC_PORT = 6000
CACHE_TTL = 60

cache = {"network_data": None, "timestamp": 0}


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


async def call_prpc(host: str, method: str, timeout: float = 5.0) -> Optional[dict]:
    url = f"http://{host}:{PRPC_PORT}/rpc"
    payload = {"jsonrpc": "2.0", "method": method, "id": 1}
    try:
        async with httpx.AsyncClient(timeout=timeout) as client:
            response = await client.post(url, json=payload, headers={"Content-Type": "application/json"})
            if response.status_code == 200:
                data = response.json()
                return data.get("result")
    except:
        pass
    return None


async def discover_all_pods() -> dict:
    """Discover all pods from the gossip network by querying known pNodes."""
    all_pods = {}
    
    async def query_node(host):
        result = await call_prpc(host, "get-pods")
        if result and "pods" in result:
            return result["pods"]
        return []
    
    # Query all known nodes concurrently
    tasks = [query_node(host) for host in PUBLIC_PNODES]
    results = await asyncio.gather(*tasks)
    
    for pods_list in results:
        for pod in pods_list:
            addr = pod.get("address", "").split(":")[0]
            if addr and addr not in all_pods:
                all_pods[addr] = {
                    "address": addr,
                    "version": pod.get("version"),
                    "last_seen": pod.get("last_seen"),
                    "last_seen_timestamp": pod.get("last_seen_timestamp"),
                    "file_size": pod.get("file_size"),
                }
    
    # Ensure our known public nodes are included
    for host in PUBLIC_PNODES:
        if host not in all_pods:
            all_pods[host] = {"address": host}
    
    return all_pods


async def get_pod_stats(host: str, gossip_info: dict = None) -> PodStats:
    """Get detailed stats for a single pod."""
    stats = PodStats(address=host)
    
    # Carry over gossip info
    if gossip_info:
        stats.last_seen = gossip_info.get("last_seen")
        stats.last_seen_timestamp = gossip_info.get("last_seen_timestamp")
        if gossip_info.get("file_size"):
            stats.file_size = gossip_info.get("file_size")
        if gossip_info.get("version"):
            stats.version = gossip_info.get("version")
    
    # Try to get version (proves node is online)
    version_result = await call_prpc(host, "get-version", timeout=3.0)
    if version_result:
        stats.version = version_result.get("version")
        stats.status = "online"
    
    # Try to get detailed stats
    stats_result = await call_prpc(host, "get-stats", timeout=3.0)
    if stats_result:
        stats.status = "online"
        
        # Try nested metadata format
        metadata = stats_result.get("metadata", {})
        if metadata:
            stats.total_bytes = metadata.get("total_bytes")
            stats.total_pages = metadata.get("total_pages")
        
        # Try nested stats format
        node_stats = stats_result.get("stats", {})
        if node_stats:
            stats.cpu_percent = node_stats.get("cpu_percent")
            stats.ram_used = node_stats.get("ram_used")
            stats.ram_total = node_stats.get("ram_total")
            stats.uptime = node_stats.get("uptime")
            stats.packets_received = node_stats.get("packets_received")
            stats.packets_sent = node_stats.get("packets_sent")
            stats.active_streams = node_stats.get("active_streams")
        
        # Try flat format (some nodes return this way)
        if not stats.cpu_percent:
            stats.cpu_percent = stats_result.get("cpu_percent")
        if not stats.ram_used:
            stats.ram_used = stats_result.get("ram_used")
        if not stats.ram_total:
            stats.ram_total = stats_result.get("ram_total")
        if not stats.uptime:
            stats.uptime = stats_result.get("uptime")
        
        # File size (storage capacity)
        if stats_result.get("file_size"):
            stats.file_size = stats_result.get("file_size")
    
    return stats


async def fetch_all_network_data() -> FullNetworkData:
    """Fetch complete network data including all pods and summary stats."""
    discovered = await discover_all_pods()
    
    # Get stats for all pods concurrently
    tasks = [get_pod_stats(addr, info) for addr, info in discovered.items()]
    all_stats = await asyncio.gather(*tasks)
    
    # Sort: online first, then by file_size (storage) descending
    all_stats.sort(key=lambda p: (
        0 if p.status == "online" else 1,
        -(p.file_size or 0)
    ))
    
    online = [p for p in all_stats if p.status == "online"]
    offline = [p for p in all_stats if p.status == "offline"]
    
    # Calculate averages from available data
    cpu_vals = [p.cpu_percent for p in online if p.cpu_percent is not None]
    uptime_vals = [p.uptime for p in online if p.uptime is not None]
    
    # Use file_size for total storage (this is what the pNodes actually report)
    total_storage = sum(p.file_size or 0 for p in online)
    
    summary = NetworkSummary(
        total_pods=len(all_stats),
        online_pods=len(online),
        offline_pods=len(offline),
        total_storage_bytes=total_storage,
        total_pages=sum(p.total_pages or 0 for p in online),
        avg_cpu_percent=round(sum(cpu_vals) / len(cpu_vals), 2) if cpu_vals else 0,
        avg_uptime_hours=round(sum(uptime_vals) / len(uptime_vals) / 3600, 2) if uptime_vals else 0,
        last_updated=datetime.utcnow().isoformat() + "Z"
    )
    
    return FullNetworkData(summary=summary, pods=all_stats)


@asynccontextmanager
async def lifespan(app: FastAPI):
    print("🚀 Xandeum pNode Analytics API starting...")
    print(f"📡 Monitoring {len(PUBLIC_PNODES)} public pNodes")
    yield
    print("👋 Shutting down...")


app = FastAPI(title="Xandeum pNode Analytics", version="1.0.0", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/")
async def root():
    return {"name": "Xandeum pNode Analytics API", "version": "1.0.0"}


@app.get("/api/network", response_model=FullNetworkData)
async def get_network_data():
    current_time = time.time()
    if cache["network_data"] and current_time - cache["timestamp"] < CACHE_TTL:
        return cache["network_data"]
    result = await fetch_all_network_data()
    cache["network_data"] = result
    cache["timestamp"] = current_time
    return result


@app.get("/api/pods", response_model=list[PodStats])
async def list_pods():
    data = await get_network_data()
    return data.pods


@app.get("/api/pod/{address}", response_model=PodStats)
async def get_single_pod(address: str):
    return await get_pod_stats(address)


@app.get("/api/health")
async def health():
    return {"status": "healthy", "timestamp": datetime.utcnow().isoformat()}


if __name__ == "__main__":
    import uvicorn
    port = int(os.environ.get("PORT", 8000))
    uvicorn.run(app, host="0.0.0.0", port=port)