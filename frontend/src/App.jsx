import React, { useState, useEffect, useRef } from 'react';

const API_BASE = 'http://localhost:5005/api';

export default function App() {
  const [deployments, setDeployments] = useState([]);
  const [formData, setFormData] = useState({ clientName: '', domain: '', image: 'nginx:latest', simulateFailure: false });
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState('');
  
  const activePollers = useRef({});

  useEffect(() => {
    fetchDeployments();
    return () => {
      Object.values(activePollers.current).forEach(clearInterval);
    };
  }, []);

  const fetchDeployments = async () => {
    try {
      const response = await fetch(`${API_BASE}/deployments`);
      const data = await response.json();
      if (data.success) {
        setDeployments(data.deployments);
        
        data.deployments.forEach(dep => {
          if (dep.status === 'Pending') {
            startPolling(dep._id);
          }
        });
      }
    } catch (err) {
      console.error('Error fetching deployments:', err);
    }
  };

  const startPolling = (id) => {
    if (activePollers.current[id]) return;

    console.log(`Starting polling for deployment ID: ${id}`);
    const interval = setInterval(async () => {
      try {
        const res = await fetch(`${API_BASE}/status/${id}`);
        const data = await res.json();

        if (data.success) {
          setDeployments(prev => 
            prev.map(item => item._id === id ? { ...item, status: data.status, logs: data.logs } : item)
          );

          if (data.status === 'Completed' || data.status === 'Failed') {
            stopPolling(id);
          }
        }
      } catch (err) {
        console.error(`Error polling status for ${id}:`, err);
      }
    }, 2000);

    activePollers.current[id] = interval;
  };

  const stopPolling = (id) => {
    if (activePollers.current[id]) {
      clearInterval(activePollers.current[id]);
      delete activePollers.current[id];
      console.log(`Stopped polling for deployment ID: ${id}`);
    }
  };

  const handleInputChange = (e) => {
    const { name, value, type, checked } = e.target;
    setFormData(prev => ({ 
      ...prev, 
      [name]: type === 'checkbox' ? checked : value 
    }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setIsSubmitting(true);

    if (!formData.clientName.trim() || !formData.domain.trim() || !formData.image.trim()) {
      setError('All fields are required.');
      setIsSubmitting(false);
      return;
    }

    try {
      const response = await fetch(`${API_BASE}/deploy`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(formData),
      });
      const data = await response.json();

      if (data.success) {
        setFormData({ clientName: '', domain: '', image: 'nginx:latest', simulateFailure: false });
        
        const newDeployment = {
          _id: data.deploymentId,
          clientName: formData.clientName,
          domain: formData.domain,
          image: formData.image,
          status: 'Pending',
          simulateFailure: formData.simulateFailure,
          logs: [`[${new Date().toLocaleTimeString()}] Deploy button clicked. Initializing pipeline...`],
          createdAt: new Date().toISOString()
        };

        setDeployments(prev => [newDeployment, ...prev]);
        startPolling(data.deploymentId);
      } else {
        setError(data.message || 'Deployment request failed.');
      }
    } catch (err) {
      setError('Could not connect to the backend server. Make sure the API is running.');
      console.error(err);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="app-container">
      <header className="app-header">
        <div className="logo-section">
          <div className="logo-icon">⚡</div>
          <div>
            <h1 className="logo-text">CloudHost</h1>
            <span style={{ fontSize: '0.75rem', color: 'hsl(var(--text-muted))' }}>CONTROL PANEL v1.0</span>
          </div>
        </div>
        <div className="server-badge">
          <span className="badge-dot"></span>
          EC2-NODE-01: ONLINE
        </div>
      </header>

      <main className="main-grid">
        <section className="glass-card">
          <h2 className="card-title">
            <span style={{ marginRight: '0.35rem' }}></span>
            Onboard New Client
          </h2>
          
          {error && (
            <div style={{
              backgroundColor: 'rgba(239, 68, 68, 0.1)',
              border: '1px solid rgba(239, 68, 68, 0.2)',
              color: 'hsl(var(--color-failure))',
              padding: '0.75rem 1rem',
              borderRadius: '8px',
              fontSize: '0.85rem',
              marginBottom: '1.25rem'
            }}>
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit}>
            <div className="form-group">
              <label className="form-label" htmlFor="clientName">Client Name</label>
              <div className="input-wrapper">
                <input
                  type="text"
                  id="clientName"
                  name="clientName"
                  placeholder="e.g. Acme Corp"
                  className="form-input"
                  value={formData.clientName}
                  onChange={handleInputChange}
                  required
                />
              </div>
            </div>

            <div className="form-group">
              <label className="form-label" htmlFor="domain">Custom Domain</label>
              <div className="input-wrapper">
                <input
                  type="text"
                  id="domain"
                  name="domain"
                  placeholder="e.g. acme.ourplatform.com"
                  className="form-input"
                  value={formData.domain}
                  onChange={handleInputChange}
                  required
                />
              </div>
            </div>

            <div className="form-group">
              <label className="form-label" htmlFor="image">Docker Image</label>
              <div className="input-wrapper">
                <input
                  type="text"
                  id="image"
                  name="image"
                  placeholder="e.g. nginx:latest"
                  className="form-input"
                  value={formData.image}
                  onChange={handleInputChange}
                  required
                />
              </div>
            </div>

            <div className="form-group" style={{ flexDirection: 'row', alignItems: 'center', gap: '0.75rem', margin: '1.25rem 0 1.5rem 0' }}>
              <input
                type="checkbox"
                id="simulateFailure"
                name="simulateFailure"
                className="form-checkbox"
                checked={formData.simulateFailure}
                onChange={handleInputChange}
                style={{ 
                  width: '18px', 
                  height: '18px', 
                  cursor: 'pointer', 
                  accentColor: 'hsl(var(--color-failure))',
                  borderRadius: '4px'
                }}
              />
              <label 
                className="form-label" 
                htmlFor="simulateFailure" 
                style={{ 
                  cursor: 'pointer', 
                  userSelect: 'none', 
                  textTransform: 'none', 
                  fontSize: '0.875rem', 
                  color: 'hsl(var(--text-secondary))',
                  letterSpacing: 'normal'
                }}
              >
                Simulate Deployment Failure
              </label>
            </div>

            <button type="submit" className="btn-submit" disabled={isSubmitting}>
              {isSubmitting ? (
                <>
                  <div className="loading-spinner"></div>
                  Queueing...
                </>
              ) : (
                <>
                  <span>Deploy to EC2</span>
                  <span>➜</span>
                </>
              )}
            </button>
          </form>
        </section>

        <section className="glass-card">
          <h2 className="card-title">
            <span style={{ marginRight: '0.35rem' }}>📊</span>
            Live Deployment Status
          </h2>

          {deployments.length === 0 ? (
            <div className="empty-state">
              <span className="empty-icon">📁</span>
              <p>No client deployments initiated yet.</p>
              <p style={{ fontSize: '0.85rem' }}>Fill out the onboarding form to launch a client container.</p>
            </div>
          ) : (
            <div className="deployments-list">
              {deployments.map((dep) => (
                <div key={dep._id} className="deployment-item">
                  <div className="deployment-header">
                    <div className="deployment-info">
                      <div className="client-name">{dep.clientName}</div>
                      <div className="client-meta">
                        <span>Domain: <strong>{dep.domain}</strong></span>
                        <span style={{ opacity: 0.3 }}>|</span>
                        <span>Image: <strong>{dep.image}</strong></span>
                      </div>
                    </div>
                    
                    <div className={`status-badge ${dep.status.toLowerCase()}`}>
                      {dep.status === 'Pending' && <span className="status-pulse"></span>}
                      {dep.status}
                    </div>
                  </div>

                  {dep.logs && dep.logs.length > 0 && (
                    <div className="deployment-logs">
                      {dep.logs.map((log, index) => (
                        <div key={index} className="log-line">
                          {log}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
