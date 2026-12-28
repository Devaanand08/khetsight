#!/bin/sh
# Downloads every public dataset into ./data (about 2 GB).
set -e
mkdir -p data && cd data
git clone --depth 1 https://github.com/pratikkayal/PlantDoc-Dataset plantdoc
git clone --depth 1 --filter=blob:none --sparse https://github.com/spMohanty/PlantVillage-Dataset pv && git -C pv sparse-checkout set raw/color
git clone --depth 1 https://github.com/ai-agriculture-circuits-and-systems/rice_leaf_disease_classification rice
git clone --depth 1 https://github.com/xgui17/Indian-Crop-Production yield1
git clone --depth 1 https://github.com/sudheerachary/rainfall-prediction x_rainfall-prediction
git clone --depth 1 https://github.com/pratikkayal/PlantDoc-Object-Detection-Dataset pdod
mkdir -p unk && cd unk        # crops the model never learned, for test_crop.py
for c in bean_disease_uganda tea_leaf_disease_classification java_plum_leaf_disease_classification chilli_leaf_classification papaya_leaf_disease_classification blackgram_plant_leaf_disease_classification; do
  git clone --depth 1 https://github.com/ai-agriculture-circuits-and-systems/$c
done
