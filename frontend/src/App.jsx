import { useState, useEffect, useCallback } from 'react';

// Backend API URL
const API_BASE = 'http://localhost:8000';

// ============================================================
// UTILITY FUNCTIONS
// ============================================================

const formatBytes = (bytes) => {
  if (!bytes || bytes === 0) return '—';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB', 'TB', 'PB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
};

const formatUptime = (seconds) => {
  if (!seconds) return '—';
  const days = Math.floor(seconds / 86400);
  const hours = Math.floor((seconds % 86400) / 3600);
  const mins = Math.floor((seconds % 3600) / 60);
  if (days > 0) return `${days}d ${hours}h`;
  if (hours > 0) return `${hours}h ${mins}m`;
  return `${mins}m`;
};

const formatPercent = (val) => {
  if (val === null || val === undefined) return '—';
  return `${val.toFixed(1)}%`;
};

const timeAgo = (timestamp) => {
  if (!timestamp) return '—';
  const now = Math.floor(Date.now() / 1000);
  const diff = now - timestamp;
  if (diff < 60) return 'Just now';
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
  return `${Math.floor(diff / 86400)}d ago`;
};

// ============================================================
// XANDEUM LOGO - Use their actual logo image
// ============================================================
// Place xandeum-logo.png in your public folder

// ============================================================
// COMPONENTS
// ============================================================

const StatCard = ({ label, value, subtitle, trend }) => (
  <div style={{
    background: '#fff',
    borderRadius: '12px',
    padding: '24px',
    boxShadow: '0 1px 3px rgba(0,0,0,0.05), 0 1px 2px rgba(0,0,0,0.1)',
    border: '1px solid #e5e7eb',
    transition: 'box-shadow 0.2s, transform 0.2s',
    cursor: 'default',
  }}
  onMouseEnter={(e) => {
    e.currentTarget.style.boxShadow = '0 4px 12px rgba(0,0,0,0.1)';
    e.currentTarget.style.transform = 'translateY(-2px)';
  }}
  onMouseLeave={(e) => {
    e.currentTarget.style.boxShadow = '0 1px 3px rgba(0,0,0,0.05), 0 1px 2px rgba(0,0,0,0.1)';
    e.currentTarget.style.transform = 'translateY(0)';
  }}
  >
    <div style={{ 
      fontSize: '13px', 
      fontWeight: '500',
      color: '#6b7280',
      marginBottom: '8px',
      textTransform: 'uppercase',
      letterSpacing: '0.5px',
    }}>
      {label}
    </div>
    <div style={{ 
      fontSize: '36px', 
      fontWeight: '700',
      color: '#111827',
      lineHeight: '1',
      fontFamily: "'Inter', sans-serif",
    }}>
      {value}
    </div>
    {subtitle && (
      <div style={{ 
        fontSize: '13px', 
        color: '#9ca3af',
        marginTop: '8px',
      }}>
        {subtitle}
      </div>
    )}
  </div>
);

const StatusPill = ({ status }) => {
  const isOnline = status === 'online';
  return (
    <div style={{
      display: 'inline-flex',
      alignItems: 'center',
      gap: '6px',
      padding: '6px 12px',
      borderRadius: '100px',
      background: isOnline ? '#ecfdf5' : '#fef2f2',
      border: `1px solid ${isOnline ? '#a7f3d0' : '#fecaca'}`,
    }}>
      <div style={{
        width: '6px',
        height: '6px',
        borderRadius: '50%',
        background: isOnline ? '#10b981' : '#ef4444',
      }} />
      <span style={{
        fontSize: '12px',
        fontWeight: '600',
        color: isOnline ? '#059669' : '#dc2626',
        textTransform: 'capitalize',
      }}>
        {status}
      </span>
    </div>
  );
};

const NodeRow = ({ node, index, isLast }) => (
  <div style={{
    display: 'grid',
    gridTemplateColumns: '60px 1.5fr 110px 90px 100px 100px 110px 100px',
    alignItems: 'center',
    padding: '16px 24px',
    borderBottom: isLast ? 'none' : '1px solid #f3f4f6',
    transition: 'background 0.15s',
    cursor: 'pointer',
  }}
  onMouseEnter={(e) => e.currentTarget.style.background = '#f9fafb'}
  onMouseLeave={(e) => e.currentTarget.style.background = 'transparent'}
  >
    <span style={{ color: '#9ca3af', fontSize: '14px', fontWeight: '500' }}>
      {index + 1}
    </span>
    <div>
      <div style={{ 
        fontFamily: "'JetBrains Mono', 'Fira Code', monospace",
        fontSize: '14px',
        fontWeight: '500',
        color: '#111827',
      }}>
        {node.address}
      </div>
      {node.version && (
        <div style={{ 
          fontSize: '12px', 
          color: '#9ca3af',
          marginTop: '2px',
        }}>
          v{node.version}
        </div>
      )}
    </div>
    <div>
      <StatusPill status={node.status} />
    </div>
    <span style={{ 
      fontFamily: 'monospace', 
      fontSize: '14px',
      color: node.cpu_percent !== null ? '#111827' : '#d1d5db',
    }}>
      {formatPercent(node.cpu_percent)}
    </span>
    <span style={{ 
      fontFamily: 'monospace', 
      fontSize: '14px',
      color: node.ram_used ? '#111827' : '#d1d5db',
    }}>
      {node.ram_used ? formatBytes(node.ram_used) : '—'}
    </span>
    <span style={{ 
      fontFamily: 'monospace', 
      fontSize: '14px',
      color: node.uptime ? '#111827' : '#d1d5db',
    }}>
      {formatUptime(node.uptime)}
    </span>
    <span style={{ 
      fontFamily: 'monospace', 
      fontSize: '14px',
      color: node.total_bytes ? '#111827' : '#d1d5db',
    }}>
      {formatBytes(node.total_bytes)}
    </span>
    <span style={{ 
      fontSize: '13px',
      color: '#6b7280',
    }}>
      {timeAgo(node.last_seen_timestamp)}
    </span>
  </div>
);

const TableHeader = () => (
  <div style={{
    display: 'grid',
    gridTemplateColumns: '60px 1.5fr 110px 90px 100px 100px 110px 100px',
    padding: '12px 24px',
    background: '#f9fafb',
    borderBottom: '1px solid #e5e7eb',
    position: 'sticky',
    top: 0,
    zIndex: 10,
  }}>
    {['#', 'Node', 'Status', 'CPU', 'Memory', 'Uptime', 'Storage', 'Last Seen'].map((label) => (
      <span key={label} style={{
        fontSize: '11px',
        fontWeight: '600',
        color: '#6b7280',
        textTransform: 'uppercase',
        letterSpacing: '0.5px',
      }}>
        {label}
      </span>
    ))}
  </div>
);

const LoadingState = () => (
  <div style={{
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    padding: '80px 40px',
    gap: '16px',
  }}>
    <div style={{
      width: '40px',
      height: '40px',
      border: '3px solid #e5e7eb',
      borderTopColor: '#1a7a6e',
      borderRadius: '50%',
      animation: 'spin 0.8s linear infinite',
    }} />
    <p style={{ color: '#6b7280', fontSize: '14px' }}>
      Fetching network data...
    </p>
  </div>
);

const ErrorState = ({ message, onRetry }) => (
  <div style={{
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    padding: '80px 40px',
    gap: '16px',
  }}>
    <div style={{ fontSize: '48px' }}>⚠️</div>
    <p style={{ color: '#dc2626', fontSize: '15px', textAlign: 'center', maxWidth: '400px' }}>
      {message}
    </p>
    <button
      onClick={onRetry}
      style={{
        padding: '10px 24px',
        background: '#1a7a6e',
        color: '#fff',
        border: 'none',
        borderRadius: '8px',
        fontSize: '14px',
        fontWeight: '600',
        cursor: 'pointer',
        transition: 'background 0.2s',
      }}
      onMouseEnter={(e) => e.target.style.background = '#15665c'}
      onMouseLeave={(e) => e.target.style.background = '#1a7a6e'}
    >
      Try Again
    </button>
  </div>
);

// ============================================================
// MAIN APP
// ============================================================

export default function App() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [lastUpdated, setLastUpdated] = useState(null);

  const fetchData = useCallback(async () => {
    setLoading(true);
    setError(null);
    
    try {
      const response = await fetch(`${API_BASE}/api/network`);
      if (!response.ok) throw new Error('Failed to fetch network data');
      const result = await response.json();
      setData(result);
      setLastUpdated(new Date());
    } catch (err) {
      setError(err.message || 'Unable to connect to the API');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchData();
    const interval = setInterval(fetchData, 60000);
    return () => clearInterval(interval);
  }, [fetchData]);

  const onlinePercent = data ? Math.round((data.summary.online_pods / data.summary.total_pods) * 100) : 0;

  return (
    <div style={{
      minHeight: '100vh',
      background: '#f8fafc',
      fontFamily: "'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
    }}>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=JetBrains+Mono:wght@400;500&display=swap');
        
        @keyframes spin {
          to { transform: rotate(360deg); }
        }
        
        * {
          margin: 0;
          padding: 0;
          box-sizing: border-box;
        }
        
        ::-webkit-scrollbar {
          width: 6px;
          height: 6px;
        }
        
        ::-webkit-scrollbar-track {
          background: #f1f5f9;
        }
        
        ::-webkit-scrollbar-thumb {
          background: #cbd5e1;
          border-radius: 3px;
        }
        
        ::-webkit-scrollbar-thumb:hover {
          background: #94a3b8;
        }
      `}</style>

      {/* Navigation */}
      <nav style={{
        background: '#fff',
        borderBottom: '1px solid #e5e7eb',
        padding: '0 32px',
        height: '64px',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        position: 'sticky',
        top: 0,
        zIndex: 100,
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
          <img 
            src="/xandeum.jpg" 
            alt="Xandeum" 
            style={{ height: '40px', width: 'auto' }}
          />
          <div style={{
            height: '32px',
            width: '1px',
            background: '#e5e7eb',
          }} />
          <span style={{
            fontSize: '15px',
            fontWeight: '600',
            color: '#374151',
          }}>
            pNode Analytics
          </span>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '20px' }}>
          {lastUpdated && (
            <span style={{ fontSize: '13px', color: '#9ca3af' }}>
              Updated {lastUpdated.toLocaleTimeString()}
            </span>
          )}
          <button
            onClick={fetchData}
            disabled={loading}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
              padding: '8px 16px',
              background: loading ? '#e5e7eb' : '#1a7a6e',
              color: loading ? '#9ca3af' : '#fff',
              border: 'none',
              borderRadius: '8px',
              fontSize: '13px',
              fontWeight: '600',
              cursor: loading ? 'not-allowed' : 'pointer',
              transition: 'all 0.2s',
            }}
            onMouseEnter={(e) => !loading && (e.target.style.background = '#15665c')}
            onMouseLeave={(e) => !loading && (e.target.style.background = '#1a7a6e')}
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
              <path d="M21 12a9 9 0 11-9-9c2.52 0 4.93 1 6.74 2.74L21 8" />
              <path d="M21 3v5h-5" />
            </svg>
            Refresh
          </button>
        </div>
      </nav>

      {/* Main Content */}
      <main style={{ maxWidth: '1400px', margin: '0 auto', padding: '32px' }}>
        {loading && !data ? (
          <LoadingState />
        ) : error ? (
          <ErrorState message={error} onRetry={fetchData} />
        ) : data ? (
          <>
            {/* Stats Grid */}
            <div style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
              gap: '16px',
              marginBottom: '32px',
            }}>
              <StatCard
                label="Total Nodes"
                value={data.summary.total_pods}
                subtitle="Discovered via gossip"
              />
              <StatCard
                label="Online"
                value={data.summary.online_pods}
                subtitle={`${onlinePercent}% availability`}
              />
              <StatCard
                label="Offline"
                value={data.summary.offline_pods}
                subtitle="Unreachable"
              />
              <StatCard
                label="Network Storage"
                value={formatBytes(data.summary.total_storage_bytes)}
                subtitle={`${data.summary.total_pages.toLocaleString()} pages`}
              />
              <StatCard
                label="Avg CPU"
                value={`${data.summary.avg_cpu_percent}%`}
                subtitle="Across online nodes"
              />
              <StatCard
                label="Avg Uptime"
                value={`${Math.round(data.summary.avg_uptime_hours)}h`}
                subtitle="Average runtime"
              />
            </div>

            {/* Nodes Table */}
            <div style={{
              background: '#fff',
              borderRadius: '12px',
              border: '1px solid #e5e7eb',
              boxShadow: '0 1px 3px rgba(0,0,0,0.05)',
              overflow: 'hidden',
            }}>
              {/* Table Header Bar */}
              <div style={{
                padding: '20px 24px',
                borderBottom: '1px solid #e5e7eb',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
              }}>
                <h2 style={{ 
                  fontSize: '16px', 
                  fontWeight: '600',
                  color: '#111827',
                }}>
                  Network Nodes
                </h2>
                <span style={{ 
                  fontSize: '13px', 
                  color: '#6b7280',
                  background: '#f3f4f6',
                  padding: '4px 12px',
                  borderRadius: '100px',
                }}>
                  {data.pods.length} nodes
                </span>
              </div>

              {/* Table */}
              <div style={{ overflowX: 'auto' }}>
                <div style={{ minWidth: '900px' }}>
                  <TableHeader />
                  {data.pods.map((node, index) => (
                    <NodeRow 
                      key={node.address} 
                      node={node} 
                      index={index}
                      isLast={index === data.pods.length - 1}
                    />
                  ))}
                </div>
              </div>
            </div>

            {/* Footer */}
            <footer style={{
              marginTop: '40px',
              paddingTop: '24px',
              borderTop: '1px solid #e5e7eb',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: '16px',
            }}>
              <div style={{ 
                fontSize: '13px', 
                color: '#9ca3af',
              }}>
                Data sourced via pRPC from the Xandeum gossip network
              </div>
              <div style={{ display: 'flex', gap: '24px' }}>
                <a 
                  href="https://xandeum.network" 
                  target="_blank" 
                  rel="noreferrer"
                  style={{ 
                    fontSize: '13px', 
                    color: '#1a7a6e',
                    textDecoration: 'none',
                    fontWeight: '500',
                  }}
                >
                  xandeum.network
                </a>
                <a 
                  href="https://docs.xandeum.network" 
                  target="_blank" 
                  rel="noreferrer"
                  style={{ 
                    fontSize: '13px', 
                    color: '#1a7a6e',
                    textDecoration: 'none',
                    fontWeight: '500',
                  }}
                >
                  Documentation
                </a>
                <a 
                  href="https://discord.gg/uqRSmmM5m" 
                  target="_blank" 
                  rel="noreferrer"
                  style={{ 
                    fontSize: '13px', 
                    color: '#1a7a6e',
                    textDecoration: 'none',
                    fontWeight: '500',
                  }}
                >
                  Discord
                </a>
              </div>
            </footer>
          </>
        ) : null}
      </main>
    </div>
  );
}