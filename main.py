import subprocess
import sys
import os

def main():
    root_dir = os.path.dirname(os.path.abspath(__file__))
    frontend_dir = os.path.join(root_dir, 'frontend')
    backend_dir = os.path.join(root_dir, 'backend')

    # Prefer virtual environment Python if available
    venv_python = os.path.join(backend_dir, 'venv', 'Scripts', 'python.exe')
    python_bin = venv_python if os.path.isfile(venv_python) else sys.executable

    print("\n" + "=" * 62)
    print("  🚀 Starting AI Business OS (Frontend & Backend)")
    print("=" * 62)
    print("  ► Frontend UI (Live React Dev):  http://localhost:3000  <-- OPEN THIS")
    print("  ► Backend API (FastAPI):         http://localhost:4000")
    print("  ► API Swagger Docs:              http://localhost:4000/api/docs")
    print("=" * 62)
    print("  Press Ctrl+C to stop both servers.\n")
    
    # Start Backend
    backend_process = subprocess.Popen(
        [python_bin, "main.py"],
        cwd=backend_dir,
        shell=True if sys.platform == 'win32' else False
    )

    # Start Frontend
    frontend_process = subprocess.Popen(
        ["npm", "run", "dev"],
        cwd=frontend_dir,
        shell=True if sys.platform == 'win32' else False
    )

    try:
        backend_process.wait()
        frontend_process.wait()
    except KeyboardInterrupt:
        print("\n🛑 Shutting down both servers...")
        backend_process.terminate()
        frontend_process.terminate()
        sys.exit(0)

if __name__ == "__main__":
    main()
