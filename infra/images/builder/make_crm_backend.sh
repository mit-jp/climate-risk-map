#!/bin/bash

ctr=climate_risk_map_backend 

buildah from --name $ctr docker.io/library/rust:latest
buildah config --entrypoint '["/opt/climate-risk-map/backend/climate_risk_map"]' $ctr
buildah commit $ctr $ctr
