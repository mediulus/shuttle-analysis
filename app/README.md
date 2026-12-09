To view the mobile app, run the following commands in the terminal:

python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
uvicorn api.server:app --port 8000

In a separate terminal, run:

cd shuttle-analysis/app
npm install
npm run dev

Then open http://localhost:5173**
