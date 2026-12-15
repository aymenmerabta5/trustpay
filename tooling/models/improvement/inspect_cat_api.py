from catboost import CatBoostClassifier
import catboost
from catboost import _catboost
m = CatBoostClassifier()
print("model methods", [x for x in dir(m) if "cat" in x.lower() or "hash" in x.lower() or "export" in x.lower()])
print("catboost module", [x for x in dir(catboost) if "hash" in x.lower() or "cat" in x.lower() or "pool" in x.lower()])
print("_catboost", [x for x in dir(_catboost) if "hash" in x.lower() or "cat" in x.lower()])
print("version", catboost.__version__)
