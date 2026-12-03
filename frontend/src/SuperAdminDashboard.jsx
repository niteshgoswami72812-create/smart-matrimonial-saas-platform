
import { useCallback, useEffect, useMemo, useState } from "react";
import api from "./api";
import "./SuperAdminDashboard.css";

const STATUSES = ["pending", "active", "expired", "cancelled"];

function getSubscriptions(data) {
  if (Array.isArray(data)) return data;

  const possibleLists = [
    data?.subscriptions,
    data?.results,
    data?.data?.subscriptions,
    data?.data?.results,
    data?.data,
  ];

  return possibleLists.find(Array.isArray) || [];
}

function displayValue(value) {
  if (value === null || value === undefined || value === "") return "—";
  if (typeof value === "object") {
    return value.name || value.title || value.slug || value.id || "—";
  }
  return String(value);
}

function formatDate(value) {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? String(value)
    : date.toLocaleDateString("en-IN");
}

function formatPrice(value) {
  if (value === null || value === undefined || value === "") return "—";

  const amount = Number(String(value).replace(/,/g, ""));
  if (!Number.isFinite(amount)) return String(value);

  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 2,
  }).format(amount);
}

function SuperAdminDashboard({ username, onLogout }) {
  const [subscriptions, setSubscriptions] = useState([]);
  const [overview, setOverview] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [updatingId, setUpdatingId] = useState(null);
  const [notice, setNotice] = useState("");

  const loadData = useCallback(async () => {
    setLoading(true);
    setError("");

    try {
      const [dashboardResponse, subscriptionsResponse] =
        await Promise.all([
          api.get("/api/accounts/super-admin/dashboard/"),
          api.get("/api/accounts/super-admin/subscriptions/"),
        ]);

      setOverview(dashboardResponse.data);
      setSubscriptions(getSubscriptions(subscriptionsResponse.data));
    } catch (err) {
      setError(
        err.response?.data?.detail ||
        err.response?.data?.error ||
        "Unable to load Super Admin data. Please try again."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const counts = useMemo(() => {
    const count = (status) =>
      subscriptions.filter(
        (item) => String(item.status || "").toLowerCase() === status
      ).length;

    return {
      total: subscriptions.length,
      active: count("active"),
      pending: count("pending"),
      expired: count("expired"),
    };
  }, [subscriptions]);

  const updateStatus = async (subscriptionId, status) => {
    setUpdatingId(subscriptionId);
    setNotice("");
    setError("");

    try {
      await api.patch(
        `/api/accounts/super-admin/subscriptions/${subscriptionId}/status/`,
        { status }
      );

      setSubscriptions((previous) =>
        previous.map((item) =>
          item.id === subscriptionId ? { ...item, status } : item
        )
      );

      setNotice(`Subscription #${subscriptionId} updated to ${status}.`);
    } catch (err) {
      setError(
        err.response?.data?.detail ||
        err.response?.data?.error ||
        "Status update failed."
      );
    } finally {
      setUpdatingId(null);
    }
  };

  return (
    <div className="sa-page">
      <header className="sa-header">
        <div className="sa-brand">
          <span className="sa-brand-icon">♥</span>
          <div>
            <h1>Smart Matrimonial</h1>
            <p>Platform Administration</p>
          </div>
        </div>

        <div className="sa-header-right">
          <span className="sa-admin-label">SUPER ADMIN</span>
          <span className="sa-username">{username || "Administrator"}</span>
          <button className="sa-logout" onClick={onLogout}>
            Logout
          </button>
        </div>
      </header>

      <main className="sa-main">
        <section className="sa-welcome">
          <div>
            <p className="sa-eyebrow">ADMINISTRATION PANEL</p>
            <h2>Super Admin Dashboard</h2>
            <p>Manage platform subscriptions and monitor their status.</p>
          </div>
          <button className="sa-refresh" onClick={loadData} disabled={loading}>
            {loading ? "Loading..." : "↻ Refresh"}
          </button>
        </section>

        {error && <div className="sa-alert sa-error">{error}</div>}
        {notice && <div className="sa-alert sa-success">{notice}</div>}

        <section className="sa-stats">
          <article className="sa-stat-card">
            <span>Total Subscriptions</span>
            <strong>{loading ? "—" : counts.total}</strong>
          </article>
          <article className="sa-stat-card">
            <span>Active</span>
            <strong>{loading ? "—" : counts.active}</strong>
          </article>
          <article className="sa-stat-card">
            <span>Pending</span>
            <strong>{loading ? "—" : counts.pending}</strong>
          </article>
          <article className="sa-stat-card">
            <span>Expired</span>
            <strong>{loading ? "—" : counts.expired}</strong>
          </article>
        </section>

        <section className="sa-table-section">
          <div className="sa-table-heading">
            <div>
              <h3>Subscription Management</h3>
              <p>View subscriptions and update their status.</p>
            </div>
            <span className="sa-total">{subscriptions.length} records</span>
          </div>

          {loading ? (
            <p className="sa-empty">Loading subscriptions...</p>
          ) : subscriptions.length === 0 ? (
            <p className="sa-empty">No subscriptions found.</p>
          ) : (
            <div className="sa-table-wrap">
              <table className="sa-table">
                <thead>
                  <tr>
                    <th>ID</th>
                    <th>Tenant</th>
                    <th>Plan</th>
                    <th>Price</th>
                    <th>Max Profiles</th>
                    <th>Start Date</th>
                    <th>End Date</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {subscriptions.map((item) => {
                    const currentStatus = String(
                      item.status || "pending"
                    ).toLowerCase();

                    return (
                      <tr key={item.id}>
                        <td>#{item.id}</td>
                        <td>{displayValue(item.tenant)}</td>
                        <td>{displayValue(item.plan)}</td>
                        <td>{formatPrice(item.price)}</td>
                        <td>{displayValue(item.max_profiles)}</td>
                        <td>{formatDate(item.start_date)}</td>
                        <td>{formatDate(item.end_date)}</td>
                        <td>
                          <select
                            className={`sa-status sa-status-${currentStatus}`}
                            value={currentStatus}
                            disabled={updatingId === item.id}
                            onChange={(event) =>
                              updateStatus(item.id, event.target.value)
                            }
                          >
                            {!STATUSES.includes(currentStatus) && (
                              <option value={currentStatus}>
                                {currentStatus}
                              </option>
                            )}
                            {STATUSES.map((status) => (
                              <option key={status} value={status}>
                                {status.toUpperCase()}
                              </option>
                            ))}
                          </select>
                          {updatingId === item.id && (
                            <small className="sa-updating">Saving...</small>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <footer className="sa-footer">
          Smart Matrimonial SaaS Platform · Super Admin
        </footer>
      </main>
    </div>
  );
}

export default SuperAdminDashboard;
