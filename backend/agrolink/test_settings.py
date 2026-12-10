from .settings import *  # noqa: F403


# Keep regression tests independent of the local MariaDB service and driver.
DATABASES = {'default': {'ENGINE': 'django.db.backends.sqlite3', 'NAME': ':memory:'}}
ALLOWED_HOSTS = ['testserver', 'localhost', '127.0.0.1']
