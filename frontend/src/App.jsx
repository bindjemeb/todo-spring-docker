import { useEffect, useState } from 'react';

const API_BASE = '/api/tasks';

export default function App() {
  const [tasks, setTasks] = useState([]);
  const [title, setTitle] = useState('');
  const [filter, setFilter] = useState('all');
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  async function loadTasks() {
    try {
      setError('');
      const res = await fetch(API_BASE);
      if (!res.ok) throw new Error(`Erreur HTTP ${res.status}`);
      const data = await res.json();
      setTasks(data);
    } catch (err) {
      setError("Impossible de charger les tâches depuis l'API Spring Boot.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadTasks();
  }, []);

  async function handleAdd(e) {
    e.preventDefault();
    const trimmed = title.trim();
    if (!trimmed) return;

    try {
      setSubmitting(true);
      setError('');
      const res = await fetch(API_BASE, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: trimmed, completed: false }),
      });
      if (!res.ok) throw new Error(`Erreur HTTP ${res.status}`);
      const created = await res.json();
      setTasks((prev) => [...prev, created]);
      setTitle('');
    } catch (err) {
      setError("Impossible d'ajouter la tâche.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleToggle(id) {
    try {
      setError('');
      const res = await fetch(`${API_BASE}/${id}/toggle`, { method: 'PATCH' });
      if (!res.ok) throw new Error(`Erreur HTTP ${res.status}`);
      const updated = await res.json();
      setTasks((prev) => prev.map((t) => (t.id === id ? updated : t)));
    } catch (err) {
      setError('Impossible de mettre à jour le statut de la tâche.');
    }
  }

  async function handleDelete(id) {
    try {
      setError('');
      const res = await fetch(`${API_BASE}/${id}`, { method: 'DELETE' });
      if (!res.ok) throw new Error(`Erreur HTTP ${res.status}`);
      setTasks((prev) => prev.filter((t) => t.id !== id));
    } catch (err) {
      setError('Impossible de supprimer la tâche.');
    }
  }

  const completedCount = tasks.filter((t) => t.completed).length;
  const activeCount = tasks.length - completedCount;

  const visibleTasks = tasks.filter((t) => {
    if (filter === 'active') return !t.completed;
    if (filter === 'completed') return t.completed;
    return true;
  });

  return (
    <div className="page">
      <main className="card">
        <header className="header">
          <div>
            <h1>Mes Tâches DEV--</h1>
            <p className="subtitle">React + Spring Boot + PostgreSQL sur Docker</p>
          </div>
          <a
            className="swagger-link"
            href="http://localhost:8080/swagger-ui.html"
            target="_blank"
            rel="noreferrer"
          >
            Swagger API ↗
          </a>
        </header>

        <form className="task-form" onSubmit={handleAdd}>
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Ajouter une nouvelle tâche..."
            disabled={submitting}
          />
          <button type="submit" disabled={submitting || !title.trim()}>
            {submitting ? 'Ajout...' : 'Ajouter'}
          </button>
        </form>

        {error && (
          <div className="alert">
            <span>{error}</span>
            <button type="button" className="retry-btn" onClick={loadTasks}>
              Réessayer
            </button>
          </div>
        )}

        <div className="toolbar">
          <div className="stats">
            <span>Total : <strong>{tasks.length}</strong></span>
            <span>En cours : <strong>{activeCount}</strong></span>
            <span>Terminées : <strong>{completedCount}</strong></span>
          </div>
          <div className="filters">
            <button
              type="button"
              className={filter === 'all' ? 'active' : ''}
              onClick={() => setFilter('all')}
            >
              Toutes
            </button>
            <button
              type="button"
              className={filter === 'active' ? 'active' : ''}
              onClick={() => setFilter('active')}
            >
              En cours
            </button>
            <button
              type="button"
              className={filter === 'completed' ? 'active' : ''}
              onClick={() => setFilter('completed')}
            >
              Terminées
            </button>
          </div>
        </div>

        {loading ? (
          <p className="empty">Chargement des tâches...</p>
        ) : visibleTasks.length === 0 ? (
          <p className="empty">Aucune tâche à afficher.</p>
        ) : (
          <ul className="task-list">
            {visibleTasks.map((task) => (
              <li key={task.id} className={`task-item ${task.completed ? 'completed' : ''}`}>
                <label className="task-label">
                  <input
                    type="checkbox"
                    checked={task.completed}
                    onChange={() => handleToggle(task.id)}
                  />
                  <span className="task-title">{task.title}</span>
                </label>
                <button
                  type="button"
                  className="delete-btn"
                  onClick={() => handleDelete(task.id)}
                  title="Supprimer cette tâche"
                >
                  Supprimer
                </button>
              </li>
            ))}
          </ul>
        )}
      </main>
    </div>
  );
}
