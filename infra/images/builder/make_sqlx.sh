#!/bin/bash

ctr=sqlx

buildah from --name $ctr docker.io/library/rust:latest
buildah run $ctr cargo install sqlx-cli

buildah config --workingdir "/opt/climate-risk-map/backend/" $ctr
buildah config --entrypoint '["sqlx"]' $ctr
buildah commit $ctr $ctr



