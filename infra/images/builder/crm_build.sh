#!/bin/bash


usage() { echo "Usage: $0 [ -d host_database_directory ] [ -p postgres_password ] [ -g git_root_directory ]" 1>&2; exit 1; }


while getopts ":d:p:g:" o; do
    case "${o}" in
        d)
            host_db_dir=${OPTARG};;
        p)
            pg_pass=${OPTARG};;
        g)
            git_root_dir=${OPTARG};;
        *)
            usage;;
    esac
done
shift $(( OPTIND - 1 ))

if [ -z "${host_db_dir}" ] || [ -z "${pg_pass}" ] || [ -z "$git_root_dir" ]; then
    usage
fi

podman pod create --name=crm_pod -p 8000:8000 -p 8002:4000

podman run --pod=crm_pod -v $host_db_dir:/var/lib/postgresql/data:Z -e POSTGRES_PASSWORD=$pg_pass -e POSTGRES_USER=user --name crm_db -d docker.io/library/postgres:14

# now stored in ~/.env and mounted
#cat << EOF >  $git_root_dir/backend/.env 
#APP_URL=0.0.0.0
#APP_PORT=8000
#EDITOR_PORT=4000
#DATABASE_URL=postgres://user:$pg_pass@localhost/crm_db
#EOF
#chmod 400 $git_root_dir/backend/.env 

./make_crm_backend.sh 
./make_sqlx.sh

podman run -v $git_root_dir/backend:/opt/climate-risk-map/backend:Z --tz=America/New_York --env-file=$HOME/.env --pod=crm_pod sqlx migrate run
podman run -d -v $git_root_dir/backend:/opt/climate-risk-map/backend:Z --tz=America/New_York --env-file=$HOME/.env --pod=crm_pod --name crm_backend climate_risk_map_backend

sleep 60

curl 0.0.0.0:8000/state

podman pod list

