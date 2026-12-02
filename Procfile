web: gunicorn config.wsgi:application --chdir server --bind 0.0.0.0:$PORT --workers 2 --timeout 60
release: python server/manage.py collectstatic --noinput
