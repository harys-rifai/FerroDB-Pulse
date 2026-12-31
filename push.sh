#!/bin/sh
git init
git remote add origin https://github.com/harys-rifai/FerroDB-Pulse.git 2>/dev/null || git remote set-url origin https://github.com/harys-rifai/FerroDB-Pulse.git
git branch -M main
git add .
git commit -m "Initial commit" 2>/dev/null || true
git push -u origin main
